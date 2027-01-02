import type { Project } from '../../../models/project';
import { songIndexPerPart, splitChipParts } from '../split-chip-parts';
import type { Chip } from '../../../chips/types';
import type { ChipRendererBinding, SharedTimelineExportSlot } from '../../../chips/base/renderer';
import type { ResourceLoader } from '../../../chips/base/resource-loader';
import { mixAudioChannels } from '../../../utils/audio-mixer';
import {
	isMixedChipSharedTimelineExport,
	renderMixedChipSharedTimelineSlots
} from './mixed-chip-shared-timeline-export';

async function getRegistry() {
	return import('../../../chips/registry');
}
import { downloadFile, sanitizeFilename } from '../../../utils/file-download';
import type { WavExportSettings } from './wav-export-settings';
import { defaultWavExportSettings } from './wav-export-settings';
import JSZip from 'jszip';
import { DEFAULT_CHIP_TYPE } from '../../../chips/chip-registration';

export type WavExportOptions = {
	onOutput?: (buffer: ArrayBuffer, filename: string) => void | Promise<void>;
	resourceLoader?: ResourceLoader;
	getChip?: (chipType: string) => Chip | null;
	disableDcFilter?: boolean;
};

type ExportChannelDescriptor = {
	songIndex: number;
	chipType: string;
	channelIndex: number;
	label: string;
	samples: Float32Array[];
};

function downmixMono(left: Float32Array, right: Float32Array): Float32Array {
	const length = Math.max(left.length, right.length);
	const mono = new Float32Array(length);
	for (let i = 0; i < length; i++) {
		mono[i] = ((left[i] ?? 0) + (right[i] ?? 0)) * 0.5;
	}
	return mono;
}

function padSamples(src: Float32Array, length: number): Float32Array {
	if (src.length >= length) return src;
	const samples = new Float32Array(length);
	samples.set(src);
	return samples;
}

const RENDERER_SAMPLE_RATE = 44100;
const RENDERING_PROGRESS_MAX = 90;
const RESAMPLING_PROGRESS = 91;
const ENCODING_PROGRESS = 92;
const DOWNLOAD_PROGRESS = 99;
const COMPLETE_PROGRESS = 100;
const STRING_TERMINATOR_SIZE = 1;

const textEncoder = new TextEncoder();

function padToEven(size: number): number {
	return size + (size % 2);
}

function writeString(view: DataView, offset: number, string: string) {
	for (let i = 0; i < string.length; i++) {
		view.setUint8(offset + i, string.charCodeAt(i));
	}
}

function resampleAudio(channels: Float32Array[], fromRate: number, toRate: number): Float32Array[] {
	if (fromRate === toRate) {
		return channels;
	}

	const ratio = fromRate / toRate;
	const newLength = Math.floor(channels[0].length / ratio);
	const resampled: Float32Array[] = [];

	for (const channel of channels) {
		const output = new Float32Array(newLength);
		for (let i = 0; i < newLength; i++) {
			const srcIndex = i * ratio;
			const srcIndexFloor = Math.floor(srcIndex);
			const srcIndexCeil = Math.min(srcIndexFloor + 1, channel.length - 1);
			const frac = srcIndex - srcIndexFloor;
			output[i] = channel[srcIndexFloor] * (1 - frac) + channel[srcIndexCeil] * frac;
		}
		resampled.push(output);
	}

	return resampled;
}

function createMetadataChunk(settings: WavExportSettings): ArrayBuffer | null {
	const fields: { tag: string; value: string }[] = [];

	if (settings.title) fields.push({ tag: 'INAM', value: settings.title });
	if (settings.artist) fields.push({ tag: 'IART', value: settings.artist });
	if (settings.album) fields.push({ tag: 'IPRD', value: settings.album });
	if (settings.year) fields.push({ tag: 'ICRD', value: settings.year });
	if (settings.comment) fields.push({ tag: 'ICMT', value: settings.comment });

	if (fields.length === 0) return null;

	let totalSize = 4;
	const fieldBuffers: ArrayBuffer[] = [];

	for (const field of fields) {
		const value = textEncoder.encode(field.value);
		const valueSize = value.length + STRING_TERMINATOR_SIZE;
		const fieldSize = 8 + padToEven(valueSize);
		const buffer = new ArrayBuffer(fieldSize);
		const view = new DataView(buffer);

		writeString(view, 0, field.tag);
		view.setUint32(4, valueSize, true);
		new Uint8Array(buffer, 8).set(value);

		fieldBuffers.push(buffer);
		totalSize += fieldSize;
	}

	const listBuffer = new ArrayBuffer(8 + totalSize);
	const listView = new DataView(listBuffer);

	writeString(listView, 0, 'LIST');
	listView.setUint32(4, totalSize, true);
	writeString(listView, 8, 'INFO');

	let offset = 12;
	for (const fieldBuffer of fieldBuffers) {
		new Uint8Array(listBuffer, offset).set(new Uint8Array(fieldBuffer));
		offset += fieldBuffer.byteLength;
	}

	return listBuffer;
}

function encodeWAV(
	samples: Float32Array[],
	sampleRate: number,
	settings: WavExportSettings
): ArrayBuffer {
	const numChannels = samples.length;
	const length = samples[0].length;
	const bitDepth = settings.bitDepth;
	const isFloat = bitDepth === 32;
	const bytesPerSample = bitDepth / 8;
	const blockAlign = numChannels * bytesPerSample;
	const byteRate = sampleRate * blockAlign;
	const dataSize = length * blockAlign;

	const metadataChunk = createMetadataChunk(settings);
	const metadataSize = metadataChunk ? metadataChunk.byteLength : 0;

	const headerSize = 44;
	const metadataOffset = headerSize + padToEven(dataSize);
	const totalSize = metadataOffset + metadataSize;
	const buffer = new ArrayBuffer(totalSize);
	const view = new DataView(buffer);

	writeString(view, 0, 'RIFF');
	view.setUint32(4, totalSize - 8, true);
	writeString(view, 8, 'WAVE');
	writeString(view, 12, 'fmt ');
	view.setUint32(16, 16, true);
	view.setUint16(20, isFloat ? 3 : 1, true);
	view.setUint16(22, numChannels, true);
	view.setUint32(24, sampleRate, true);
	view.setUint32(28, byteRate, true);
	view.setUint16(32, blockAlign, true);
	view.setUint16(34, bitDepth, true);
	writeString(view, 36, 'data');
	view.setUint32(40, dataSize, true);

	let offset = headerSize;

	if (isFloat) {
		const output = new Float32Array(buffer, offset, length * numChannels);
		for (let i = 0; i < length; i++) {
			for (let channel = 0; channel < numChannels; channel++) {
				output[i * numChannels + channel] = Math.max(-1, Math.min(1, samples[channel][i]));
			}
		}
	} else if (bitDepth === 24) {
		for (let i = 0; i < length; i++) {
			for (let channel = 0; channel < numChannels; channel++) {
				const s = Math.max(-1, Math.min(1, samples[channel][i]));
				const val = Math.round(s * (s < 0 ? 0x800000 : 0x7fffff));
				view.setInt8(offset++, val & 0xff);
				view.setInt8(offset++, (val >> 8) & 0xff);
				view.setInt8(offset++, (val >> 16) & 0xff);
			}
		}
	} else {
		const output = new Int16Array(buffer, offset, length * numChannels);
		for (let i = 0; i < length; i++) {
			for (let channel = 0; channel < numChannels; channel++) {
				const s = Math.max(-1, Math.min(1, samples[channel][i]));
				output[i * numChannels + channel] = s < 0 ? s * 0x8000 : s * 0x7fff;
			}
		}
	}

	if (metadataChunk) {
		new Uint8Array(buffer, metadataOffset).set(new Uint8Array(metadataChunk));
	}

	return buffer;
}

export type { ChipRenderer } from '../../../chips/base/renderer';

class WavExportService {
	private disableDcFilter = false;

	private async tryRenderSharedTimelineSlots(
		project: Project,
		nonempty: number[],
		separateChannels: boolean,
		stereo: boolean,
		loops: number,
		resourceLoader: ResourceLoader | undefined,
		getChip: ((chipType: string) => Chip | null) | undefined,
		onProgress: ((progress: number, message: string) => void) | undefined,
		abortSignal: AbortSignal | undefined
	): Promise<Map<number, Float32Array[]> | null> {
		const sharedSlots = await this.buildSharedTimelineExportSlots(project, nonempty, getChip);
		if (!sharedSlots) {
			return null;
		}
		if (abortSignal?.aborted) {
			throw new Error('Export cancelled');
		}

		if (isMixedChipSharedTimelineExport(sharedSlots)) {
			onProgress?.(2, 'Rendering chips with shared project playback timeline...');
			const resolveChip = getChip ?? (await getRegistry()).getChipByType;
			const parts = await renderMixedChipSharedTimelineSlots(
				project,
				sharedSlots,
				resolveChip,
				{ separateChannels, stereo, loopCount: loops },
				resourceLoader,
				onProgress
			);
			return new Map(parts.map((part) => [part.songIndex, part.channels] as const));
		}

		const chip = await this.getChipForSong(project, nonempty[0]!, getChip);
		const renderer = chip.createRenderer(resourceLoader, this.chipRendererBinding(chip));
		const renderShared = renderer?.renderSharedTimelineSlots;
		if (!renderer || typeof renderShared !== 'function') {
			return null;
		}
		onProgress?.(2, 'Rendering chips with shared project playback timeline...');
		const parts = await renderShared.call(renderer, project, sharedSlots, onProgress, {
			separateChannels,
			stereo,
			loopCount: loops,
			disableDcFilter: this.disableDcFilter
		});
		return new Map(parts.map((p) => [p.songIndex, p.channels] as const));
	}

	private async getChipForSong(
		project: Project,
		songIndex: number,
		getChipOverride?: (chipType: string) => Chip | null
	): Promise<Chip> {
		const resolveChip = getChipOverride ?? (await getRegistry()).getChipByType;
		const song = project.songs[songIndex];

		if (song?.chipType) {
			const chip = resolveChip(song.chipType);
			if (chip) {
				return chip;
			}
		}

		const defaultChip = resolveChip(DEFAULT_CHIP_TYPE);
		if (!defaultChip) {
			throw new Error('No chip available');
		}
		return defaultChip;
	}

	private chipRendererBinding(chip: Chip): ChipRendererBinding {
		return { chipType: chip.type, audioSlotKind: chip.audioSlotKind };
	}

	private nonemptySongIndices(project: Project): number[] {
		const out: number[] = [];
		for (let i = 0; i < project.songs.length; i++) {
			const song = project.songs[i];
			if (song?.patterns?.length) {
				out.push(i);
			}
		}
		return out;
	}

	private async buildSharedTimelineExportSlots(
		project: Project,
		indices: number[],
		getChipOverride?: (chipType: string) => Chip | null
	): Promise<SharedTimelineExportSlot[] | null> {
		if (indices.length < 2) {
			return null;
		}
		const slots: SharedTimelineExportSlot[] = [];
		for (const i of indices) {
			const chip = await this.getChipForSong(project, i, getChipOverride);
			slots.push({ songIndex: i, audioSlotKind: chip.audioSlotKind });
		}
		return slots;
	}

	private calculateSongProgressRange(
		songIndex: number,
		totalSongs: number
	): { start: number; end: number } {
		return {
			start: (songIndex / totalSongs) * RENDERING_PROGRESS_MAX,
			end: ((songIndex + 1) / totalSongs) * RENDERING_PROGRESS_MAX
		};
	}

	private async renderSong(
		project: Project,
		songIndex: number,
		totalSongs: number,
		loops: number,
		onProgress?: (progress: number, message: string) => void,
		separateChannels?: boolean,
		stereo?: boolean,
		resourceLoader?: ResourceLoader,
		getChipOverride?: (chipType: string) => Chip | null
	): Promise<Float32Array[]> {
		const song = project.songs[songIndex];
		if (!song || song.patterns.length === 0) {
			const progress = (songIndex / totalSongs) * RENDERING_PROGRESS_MAX;
			onProgress?.(progress, `Skipping empty chip ${songIndex + 1}/${totalSongs}...`);
			throw new Error('Song is empty');
		}

		const { start: progressStart, end: progressEnd } = this.calculateSongProgressRange(
			songIndex,
			totalSongs
		);

		onProgress?.(
			progressStart,
			`Rendering chip ${songIndex + 1}/${totalSongs} (${song.chipType || 'unknown chip'})...`
		);

		const chip = await this.getChipForSong(project, songIndex, getChipOverride);
		onProgress?.(
			progressStart + 2,
			`Loading ${chip.name} renderer for chip ${songIndex + 1}...`
		);

		const renderer = chip.createRenderer(resourceLoader, this.chipRendererBinding(chip));
		if (!renderer) {
			throw new Error(`No renderer available for ${chip.name} (chip ${songIndex + 1})`);
		}

		onProgress?.(progressStart + 5, `Rendering chip ${songIndex + 1}/${totalSongs}...`);

		return renderer.render(
			project,
			songIndex,
			(progress, message) => {
				const mappedProgress =
					progressStart + 5 + (progress / 100) * (progressEnd - progressStart - 5);
				onProgress?.(mappedProgress, `Chip ${songIndex + 1}/${totalSongs}: ${message}`);
			},
			{
				separateChannels: separateChannels ?? false,
				stereo: stereo === true,
				loopCount: loops,
				disableDcFilter: this.disableDcFilter
			}
		);
	}

	private async buildSeparateChannels(
		project: Project,
		renderedBySongIndex: Map<number, Float32Array[]>,
		stereo: boolean,
		getChipOverride?: (chipType: string) => Chip | null
	): Promise<ExportChannelDescriptor[]> {
		const resolveChip = getChipOverride ?? (await getRegistry()).getChipByType;
		const descriptors: ExportChannelDescriptor[] = [];
		let maxLength = 0;
		for (const channels of renderedBySongIndex.values()) {
			if (channels[0].length > maxLength) {
				maxLength = channels[0].length;
			}
		}

		const sortedSongIndices = Array.from(renderedBySongIndex.keys()).sort((a, b) => a - b);
		for (const songIndex of sortedSongIndices) {
			const song = project.songs[songIndex];
			const chip = song?.chipType ? resolveChip(song.chipType) : null;
			const labels =
				song?.getSchema?.()?.channelLabels ?? chip?.schema?.channelLabels ?? ['L', 'R'];
			const channels = renderedBySongIndex.get(songIndex)!;
			const chipType = song?.chipType ?? 'unknown';

			const stride = stereo ? 2 : 1;
			for (let ch = 0; ch < channels.length; ch += stride) {
				const stemIndex = ch / stride;
				const label = labels[stemIndex] ?? `Ch${stemIndex}`;
				const samples: Float32Array[] = [];
				for (let part = 0; part < stride; part++) {
					samples.push(padSamples(channels[ch + part] ?? new Float32Array(), maxLength));
				}
				descriptors.push({
					songIndex,
					chipType,
					channelIndex: stemIndex,
					label,
					samples
				});
			}
		}

		return descriptors;
	}

	async export(
		source: Project,
		settings: WavExportSettings,
		onProgress?: (progress: number, message: string) => void,
		abortSignal?: AbortSignal,
		options?: WavExportOptions
	): Promise<void> {
		const { onOutput, resourceLoader, getChip } = options ?? {};
		this.disableDcFilter = options?.disableDcFilter ?? false;
		const project = splitChipParts(source);
		onProgress?.(0, 'Preparing export...');

		if (abortSignal?.aborted) {
			throw new Error('Export cancelled');
		}

		if (project.songs.length === 0) {
			throw new Error('Project has no chips');
		}

		const totalSongs = project.songs.length;
		const separateFiles = settings.channelMode === 'separateFiles';
		const stereo = settings.stereo !== false;

		if (separateFiles) {
			const renderedBySongIndex = new Map<number, Float32Array[]>();
			const nonempty = this.nonemptySongIndices(project);

			const sharedBySong = await this.tryRenderSharedTimelineSlots(
				project,
				nonempty,
				true,
				stereo,
				settings.loops,
				resourceLoader,
				getChip,
				onProgress,
				abortSignal
			);
			let didSharedTimelineSlotsExport = false;
			if (sharedBySong) {
				for (const [songIndex, channels] of sharedBySong) {
					renderedBySongIndex.set(songIndex, channels);
				}
				didSharedTimelineSlotsExport = true;
			}

			if (!didSharedTimelineSlotsExport) {
				for (let i = 0; i < project.songs.length; i++) {
					if (abortSignal?.aborted) {
						throw new Error('Export cancelled');
					}
					try {
						const channels = await this.renderSong(
							project,
							i,
							totalSongs,
							settings.loops,
							onProgress,
							true,
							stereo,
							resourceLoader,
							getChip
						);
						renderedBySongIndex.set(i, channels);
					} catch (error) {
						if (error instanceof Error && error.message === 'Song is empty') {
							continue;
						}
						throw error;
					}
				}
			}

			if (abortSignal?.aborted) {
				throw new Error('Export cancelled');
			}

			if (renderedBySongIndex.size === 0) {
				throw new Error('No audio data to export');
			}

			const descriptors = await this.buildSeparateChannels(
				project,
				renderedBySongIndex,
				stereo,
				getChip
			);
			if (settings.sampleRate !== RENDERER_SAMPLE_RATE) {
				onProgress?.(RESAMPLING_PROGRESS, `Resampling to ${settings.sampleRate} Hz...`);
			}

			const baseFilename = settings.title || project.name || 'export';
			const sanitizedBase = sanitizeFilename(baseFilename);

			onProgress?.(ENCODING_PROGRESS, 'Creating ZIP archive...');
			const zip = new JSZip();
			const chipIndices = songIndexPerPart(source);
			for (let i = 0; i < descriptors.length; i++) {
				if (abortSignal?.aborted) {
					throw new Error('Export cancelled');
				}
				const d = descriptors[i]!;
				const channelFilename = `${sanitizedBase}_song${chipIndices[d.songIndex]! + 1}_${d.chipType}_${d.label}.wav`;
				const samples =
					settings.sampleRate === RENDERER_SAMPLE_RATE
						? d.samples
						: resampleAudio(d.samples, RENDERER_SAMPLE_RATE, settings.sampleRate);
				const wavBuffer = encodeWAV(samples, settings.sampleRate, settings);
				zip.file(channelFilename, wavBuffer);
			}

			if (abortSignal?.aborted) {
				throw new Error('Export cancelled');
			}

			onProgress?.(DOWNLOAD_PROGRESS, 'Downloading...');
			const zipOutputType = onOutput ? 'arraybuffer' : 'blob';
			const zipOutput = await zip.generateAsync({ type: zipOutputType });
			if (onOutput) {
				await onOutput(zipOutput as ArrayBuffer, `${sanitizedBase}_channels.zip`);
			} else {
				await downloadFile(zipOutput as Blob, `${sanitizedBase}_channels.zip`);
			}

			onProgress?.(COMPLETE_PROGRESS, 'Complete!');
			return;
		}

		const renderedSongs: Float32Array[][] = [];
		const nonempty = this.nonemptySongIndices(project);

		const sharedBySong = await this.tryRenderSharedTimelineSlots(
			project,
			nonempty,
			false,
			stereo,
			settings.loops,
			resourceLoader,
			getChip,
			onProgress,
			abortSignal
		);
		let didSharedTimelineSlotsExport = false;
		if (sharedBySong) {
			for (const idx of nonempty) {
				const ch = sharedBySong.get(idx);
				if (ch) {
					renderedSongs.push(ch);
				}
			}
			didSharedTimelineSlotsExport = true;
		}

		if (!didSharedTimelineSlotsExport) {
			for (let i = 0; i < project.songs.length; i++) {
				if (abortSignal?.aborted) {
					throw new Error('Export cancelled');
				}
				try {
					const channels = await this.renderSong(
						project,
						i,
						totalSongs,
						settings.loops,
						onProgress,
						false,
						false,
						resourceLoader,
						getChip
					);
					renderedSongs.push(channels);
				} catch (error) {
					if (error instanceof Error && error.message === 'Song is empty') {
						continue;
					}
					throw error;
				}
			}
		}

		if (abortSignal?.aborted) {
			throw new Error('Export cancelled');
		}

		if (renderedSongs.length === 0) {
			throw new Error('No audio data to export');
		}

		onProgress?.(RENDERING_PROGRESS_MAX, 'Mixing chips...');
		const [mixedLeft, mixedRight] = mixAudioChannels(renderedSongs);
		let outputChannels = stereo
			? [mixedLeft, mixedRight]
			: [downmixMono(mixedLeft, mixedRight)];

		if (abortSignal?.aborted) {
			throw new Error('Export cancelled');
		}

		if (settings.sampleRate !== RENDERER_SAMPLE_RATE) {
			onProgress?.(RESAMPLING_PROGRESS, `Resampling to ${settings.sampleRate} Hz...`);
			outputChannels = resampleAudio(
				outputChannels,
				RENDERER_SAMPLE_RATE,
				settings.sampleRate
			);

			if (abortSignal?.aborted) {
				throw new Error('Export cancelled');
			}
		}

		onProgress?.(ENCODING_PROGRESS, 'Encoding WAV file...');
		const wavBuffer = encodeWAV(outputChannels, settings.sampleRate, settings);
		const filename = settings.title || project.name || 'export';
		const sanitizedFilename = sanitizeFilename(filename);

		if (abortSignal?.aborted) {
			throw new Error('Export cancelled');
		}

		onProgress?.(DOWNLOAD_PROGRESS, 'Downloading...');
		if (onOutput) {
			await onOutput(wavBuffer, `${sanitizedFilename}.wav`);
		} else {
			await downloadFile(
				new Blob([wavBuffer], { type: 'audio/wav' }),
				`${sanitizedFilename}.wav`
			);
		}

		onProgress?.(COMPLETE_PROGRESS, 'Complete!');
	}
}

const wavExportService = new WavExportService();

export async function exportToWAV(
	project: Project,
	settings: WavExportSettings = defaultWavExportSettings,
	onProgress?: (progress: number, message: string) => void,
	abortSignal?: AbortSignal,
	options?: WavExportOptions
): Promise<void> {
	try {
		await wavExportService.export(project, settings, onProgress, abortSignal, options);
	} catch (error) {
		if (error instanceof Error && error.message === 'Export cancelled') {
			onProgress?.(0, 'Export cancelled');
			throw error;
		}
		console.error('Failed to export WAV:', error);
		onProgress?.(0, `Error: ${error instanceof Error ? error.message : 'Unknown error'}`);
		throw error;
	}
}
