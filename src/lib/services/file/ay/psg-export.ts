import {
	planIndependentPlayback,
	projectForSong,
	type IndependentPlaybackPlan
} from '../../playback/project-sequences';
import type { Project } from '../../../models/project';
import { splitChipParts } from '../split-chip-parts';
import { EffectType, NoteName, type Pattern, type Song } from '../../../models/song';
import { downloadFile, sanitizeFilename } from '../../../utils/file-download';
import { getTotalVirtualChannelCount } from '../../../models/virtual-channels';
import JSZip from 'jszip';
import {
	AY_FORMAT_CHIP_TYPE,
	AY_REGISTER_COUNT,
	convertRegisterStateToAYRegisters,
	createDisabledTaymSampleStates,
	createTaymSampleCaptureTracker,
	suppressSidForTaymSampleChannels,
	type TaymSampleCaptureTracker,
	extractHardwareEnvFmStates,
	extractHardwareFmStates,
	extractHardwareSampleStates,
	extractHardwareTaymSampleStates,
	extractHardwareSidStates,
	extractHardwareSyncBuzzerStates,
	TONE_CHANNELS,
	type CapturedAySampleInstrument,
	type SongCaptureFrame
} from './ay-export-utils';
import { filterInstrumentsForChip } from '../../instrument/instrument-filter';
import { itemsForSong } from '../../../utils/song-bank';
import { DEFAULT_CHIP_TYPE } from '../../../chips/chip-registration';
import { chipCount, type ChipConfiguration } from '../chip-configuration';
import { LoopFrameFinder } from '../loop-frame';
import { isSoundingNoteName } from '../../../utils/note-utils';
import { PT3_MODE_SETTING, ayIsYmChip } from '../../../chips/ay/song-settings';
import type {
	AyAudioDriver,
	AyPatternProcessor,
	AyRegisterState,
	AyTrackerModules,
	AyTrackerState,
	AyVirtualMixer
} from '../../../chips/ay/tracker-runtime';

const DEFAULT_SPEED = 6;
const CAPTURE_OUTPUT_SAMPLE_RATE = 44100;

export type SongCaptureResult = {
	frames: SongCaptureFrame[];
	orderIndices: number[];
	rowStarts: number[];
	songEnded: boolean;
	instruments: CapturedAySampleInstrument[];
	chipFrequency: number;
	interruptFrequency: number;
	isYm: boolean;
	loopFrame?: number;
};

export type PsgExportModules = AyTrackerModules;

export type CaptureRegisterOptions = {
	captureDigiSamples?: boolean;
};

type AyCaptureTick = {
	state: AyTrackerState;
	patternProcessor: AyPatternProcessor;
	audioDriver: AyAudioDriver;
	registerState: AyRegisterState;
	mixer: AyVirtualMixer;
	patterns: Pattern[];
	chipFrequency: number;
	frames: SongCaptureFrame[];
	orderIndices: number[];
	rowStarts: number[];
	taymSampleTracker: TaymSampleCaptureTracker;
	captureDigiSamples: boolean;
	samplesPerInterrupt: number;
	songIndex: number;
	instrumentHasSample?: PsgExportModules['instrumentHasSample'];
	advanceSamplePosition?: PsgExportModules['advanceSamplePosition'];
};

export function canExportPsg(config: ChipConfiguration): boolean {
	return chipCount(config, AY_FORMAT_CHIP_TYPE) === 1;
}

export function canExportPsgZip(config: ChipConfiguration): boolean {
	return chipCount(config, AY_FORMAT_CHIP_TYPE) > 1;
}

export function listAySongIndices(project: Project): number[] {
	const aySongIndices: number[] = [];
	for (let index = 0; index < project.songs.length; index++) {
		const song = project.songs[index];
		if (song && (song.chipType || DEFAULT_CHIP_TYPE) === AY_FORMAT_CHIP_TYPE) {
			aySongIndices.push(index);
		}
	}
	return aySongIndices;
}

export function resolveSingleAySongIndex(project: Project, songIndex: number = 0): number {
	const aySongIndices = listAySongIndices(project);
	return aySongIndices.length === 1 ? aySongIndices[0]! : songIndex;
}

export function encodePSG(registerFrames: number[][]): ArrayBuffer {
	const headerSize = 16;
	const data: number[] = [];

	data.push(0x50);
	data.push(0x53);
	data.push(0x47);
	data.push(0x1a);

	for (let i = 0; i < 12; i++) {
		data.push(0);
	}

	const currentRegs = new Array(AY_REGISTER_COUNT).fill(0);

	for (const frameRegs of registerFrames) {
		data.push(0xff);

		for (let reg = 0; reg < AY_REGISTER_COUNT; reg++) {
			const value = frameRegs[reg];
			if (value !== currentRegs[reg]) {
				data.push(reg);
				data.push(value);
				currentRegs[reg] = value;
			}
		}
	}

	data.push(0xfd);

	const buffer = new ArrayBuffer(headerSize + data.length);
	const view = new Uint8Array(buffer);
	for (let i = 0; i < data.length; i++) {
		view[i] = data[i];
	}

	return buffer;
}

class PsgExportService {
	private getPatterns(song: Song, patternOrder: number[]): Pattern[] {
		const patterns: Pattern[] = [];
		for (const patternId of patternOrder) {
			const pattern = song.patterns.find((p) => p.id === patternId);
			if (pattern) {
				patterns.push(pattern);
			}
		}
		return patterns;
	}

	private calculateTotalRows(song: Song, patternOrder: number[]): number {
		let totalRows = 0;
		for (const patternId of patternOrder) {
			const pattern = song.patterns.find((p) => p.id === patternId);
			if (pattern) {
				totalRows += pattern.length;
			}
		}
		return totalRows;
	}

	private rowHasPortamentoCommand(
		row: { effects?: ReadonlyArray<{ effect?: number } | null> } | undefined
	): boolean {
		return row?.effects?.some((effect) => effect?.effect === EffectType.Portamento) ?? false;
	}

	private readSampleRestartFlags(state: AyTrackerState): boolean[] {
		const flags = new Array(TONE_CHANNELS).fill(false);
		if (state.timeline.currentTick !== 0 || !state.currentPattern) {
			return flags;
		}
		const rowIndex = state.timeline.currentRow;
		const channels = state.currentPattern.channels ?? [];
		for (let channelIndex = 0; channelIndex < TONE_CHANNELS; channelIndex++) {
			const row = channels[channelIndex]?.rows?.[rowIndex];
			if (
				row &&
				row.note &&
				isSoundingNoteName(row.note.name as NoteName) &&
				!this.rowHasPortamentoCommand(row) &&
				!state.channelPortamentoActive?.[channelIndex]
			) {
				flags[channelIndex] = true;
			}
		}
		return flags;
	}

	private pushCaptureFrame(tick: AyCaptureTick): void {
		const {
			state,
			patternProcessor,
			audioDriver,
			registerState,
			mixer,
			chipFrequency,
			frames,
			orderIndices,
			rowStarts,
			taymSampleTracker,
			captureDigiSamples,
			samplesPerInterrupt,
			instrumentHasSample,
			advanceSamplePosition
		} = tick;

		if (state.timeline.currentTick === 0) {
			rowStarts.push(frames.length);
		}
		if (state.timeline.currentTick === 0 && state.currentPattern) {
			patternProcessor.parsePatternRow(
				state.currentPattern,
				state.timeline.currentRow,
				registerState
			);
			patternProcessor.processSpeedTable();
		}

		const sampleRestartFlags = this.readSampleRestartFlags(state);
		patternProcessor.processTrackerTick(registerState);

		const stateToConvert = mixer.hasVirtualChannels()
			? mixer.merge(registerState, state)
			: registerState;
		const ayRegisters = convertRegisterStateToAYRegisters(stateToConvert);
		const sample = captureDigiSamples
			? extractHardwareSampleStates(
					state,
					(channelIndex) => audioDriver.getEffectiveTone(state, channelIndex),
					(channelIndex) =>
						mixer.hasVirtualChannels()
							? mixer.getHardwareChannelIndex(channelIndex)
							: channelIndex
				)
			: Array.from({ length: TONE_CHANNELS }, (_, hardwareChannelIndex) => ({
					enabled: false,
					hardwareChannelIndex,
					instrumentIndex: -1,
					position: 0,
					phase: 0,
					effectiveTone: 0
				}));
		const samples =
			captureDigiSamples && !mixer.hasVirtualChannels()
				? extractHardwareTaymSampleStates(
						state,
						registerState,
						taymSampleTracker,
						chipFrequency,
						sampleRestartFlags
					)
				: createDisabledTaymSampleStates();
		const sid = extractHardwareSidStates(stateToConvert);
		if (captureDigiSamples) {
			suppressSidForTaymSampleChannels(sid, samples);
		}
		frames.push({
			registers: [...ayRegisters],
			sid,
			syncbuzzer: extractHardwareSyncBuzzerStates(stateToConvert),
			fm: extractHardwareFmStates(stateToConvert),
			envFm: extractHardwareEnvFmStates(stateToConvert),
			sample,
			samples
		});
		orderIndices.push(state.timeline.currentPatternOrderIndex);
		if (mixer.hasVirtualChannels()) {
			registerState.forceEnvelopeShapeWrite = false;
		}

		if (captureDigiSamples && instrumentHasSample && advanceSamplePosition) {
			for (
				let channelIndex = 0;
				channelIndex < state.channelInstruments.length;
				channelIndex++
			) {
				if (state.channelMuted?.[channelIndex]) continue;
				if (!state.channelSoundEnabled?.[channelIndex]) continue;
				const instrumentIndex = state.channelInstruments[channelIndex];
				const instrument = instrumentIndex >= 0 ? state.instruments[instrumentIndex] : null;
				if (!instrumentHasSample(instrument)) continue;
				const effectiveTone = audioDriver.getEffectiveTone(state, channelIndex);
				if (effectiveTone <= 0) continue;
				for (let sampleIndex = 0; sampleIndex < samplesPerInterrupt; sampleIndex++) {
					const playback = advanceSamplePosition(
						state,
						channelIndex,
						instrument,
						CAPTURE_OUTPUT_SAMPLE_RATE,
						effectiveTone
					);
					if (!playback.active) {
						state.channelSoundEnabled[channelIndex] = false;
						break;
					}
				}
			}
		}
	}

	private async captureTicks(
		ticks: AyCaptureTick[],
		song: { patterns: Array<{ id: number; length: number }> },
		totalRows: number,
		onProgress?: (progress: number, message: string) => void,
		abortSignal?: AbortSignal
	): Promise<Pick<SongCaptureResult, 'songEnded' | 'loopFrame'>> {
		const leader = ticks[0]!;
		const timeline = leader.state.timeline;
		const loopFrameFinder = new LoopFrameFinder();
		let loopFrame: number | undefined;
		let totalTicks = 0;
		const maxTicks = 1000000;
		let lastProgressUpdate = 0;
		let lastProgressTime = Date.now();

		onProgress?.(50, 'Capturing register states...');

		while (totalTicks < maxTicks) {
			if (abortSignal?.aborted) {
				throw new Error('Export cancelled');
			}

			const now = Date.now();
			if (
				(totalTicks - lastProgressUpdate >= 1000 || now - lastProgressTime >= 100) &&
				totalTicks > 0
			) {
				let currentRow = 0;
				for (let i = 0; i < timeline.currentPatternOrderIndex; i++) {
					const patternId = timeline.patternOrder[i];
					const pattern = song.patterns.find((entry) => entry.id === patternId);
					if (pattern) {
						currentRow += pattern.length;
					}
				}
				if (leader.state.currentPattern) {
					currentRow += timeline.currentRow;
				}
				onProgress?.(
					50 + (currentRow / totalRows) * 50,
					`Capturing... ${currentRow}/${totalRows} rows`
				);
				lastProgressUpdate = totalTicks;
				lastProgressTime = now;
				await new Promise((resolve) => setTimeout(resolve, 0));
			}

			if (timeline.currentTick === 0) {
				loopFrame = loopFrameFinder.findRepeat(timeline, leader.frames.length);
				if (loopFrame !== undefined) break;
			}

			const playbackTicks =
				ticks.length <= 1 ? ticks : [...ticks].sort((a, b) => b.songIndex - a.songIndex);
			for (const tick of playbackTicks) {
				this.pushCaptureFrame(tick);
			}

			const singleChip = ticks.length === 1;
			const leaderLen = singleChip
				? (leader.state.currentPattern?.length ?? 0)
				: this.leaderPatternRowCount(ticks);
			const needsPatternChange = singleChip
				? leader.state.advancePosition()
				: leader.state.advancePosition(leaderLen);
			if (timeline.songEnded) {
				break;
			}
			if (needsPatternChange) {
				if (timeline.currentPatternOrderIndex >= timeline.patternOrder.length) {
					break;
				}
				let missingPattern = false;
				for (const tick of ticks) {
					if (timeline.currentPatternOrderIndex < tick.patterns.length) {
						tick.state.setPattern(tick.patterns[timeline.currentPatternOrderIndex]!);
					} else if (singleChip) {
						missingPattern = true;
					}
				}
				if (missingPattern) {
					break;
				}
			}

			totalTicks++;
		}
		return { songEnded: timeline.songEnded === true, loopFrame };
	}

	async captureSongFrames(
		project: Project,
		songIndex: number,
		modules: PsgExportModules,
		onProgress?: (progress: number, message: string) => void,
		abortSignal?: AbortSignal,
		captureOptions: CaptureRegisterOptions = {}
	): Promise<SongCaptureResult> {
		const songProject = projectForSong(project, songIndex);
		const created = this.createSharedCaptureTick(
			songProject,
			songIndex,
			modules,
			captureOptions,
			null,
			true
		);
		const song = project.songs[songIndex]!;
		const totalRows = this.calculateTotalRows(song, songProject.patternOrder || [0]);
		const ending = await this.captureTicks(
			[created.tick],
			song,
			totalRows,
			onProgress,
			abortSignal
		);
		return { ...created.result, ...ending };
	}

	private createSharedCaptureTick(
		project: Project,
		songIndex: number,
		modules: PsgExportModules,
		captureOptions: CaptureRegisterOptions,
		sharedTimeline: unknown | null,
		ownsTimeline: boolean
	): { tick: AyCaptureTick; result: SongCaptureResult; timeline: unknown } {
		const song = project.songs[songIndex];
		if (!song || song.patterns.length === 0) {
			throw new Error('Song is empty');
		}

		const chipFrequency = song.chipFrequency ?? 1773400;
		const interruptFrequency = song.interruptFrequency ?? 50;
		const isYm = ayIsYmChip(song, chipFrequency);

		const {
			AyumiState,
			TrackerPatternProcessor,
			AYAudioDriver,
			AYChipRegisterState,
			VirtualChannelMixer
		} = modules;
		const virtualChannelMap: Record<number, number> = song.virtualChannelMap ?? {};
		const hasVirtual = Object.values(virtualChannelMap).some((c: number) => c > 1);
		const totalChannelCount = hasVirtual
			? getTotalVirtualChannelCount(TONE_CHANNELS, virtualChannelMap)
			: TONE_CHANNELS;

		const filteredInstruments = filterInstrumentsForChip(
			project.instruments,
			song.chipType || DEFAULT_CHIP_TYPE,
			songIndex
		);
		const state = sharedTimeline
			? new AyumiState(totalChannelCount, sharedTimeline)
			: new AyumiState(totalChannelCount);
		const timeline = state.timeline;

		state.envelopePitchDithering = song.getSetting('envelopePitchDithering') === true;
		state.pt3Mode = song.getSetting(PT3_MODE_SETTING) === true;
		state.setTuningTable(song.tuningTable);
		state.setCommandDelayStyle(song.commandDelayStyle);
		state.setInstruments(filteredInstruments);
		state.setTables(itemsForSong(project.tables, songIndex));
		if (ownsTimeline) {
			state.setPatternOrder(project.patternOrder || [0], project.loopPointId || 0);
			state.setSpeed(project.initialSpeed || DEFAULT_SPEED);
			state.setTempo(project.tempo ?? 0);
			if (song.interruptFrequency) {
				timeline.intFrequency = song.interruptFrequency;
			}
		}
		if (typeof state.setChipVariant === 'function') {
			state.setChipVariant(isYm ? 'YM' : 'AY');
		}
		if (typeof state.setAymFrequency === 'function') {
			state.setAymFrequency(chipFrequency);
		} else if (state.aymFrequency !== undefined) {
			state.aymFrequency = chipFrequency;
		}

		const audioDriver = new AYAudioDriver(totalChannelCount);
		const registerState = new AYChipRegisterState(totalChannelCount);
		const mixer = new VirtualChannelMixer();
		if (hasVirtual) {
			mixer.configure(virtualChannelMap, TONE_CHANNELS, song.virtualChannelRoles ?? {});
		}
		const patternProcessor = new TrackerPatternProcessor(state, audioDriver, {
			postMessage: () => {}
		});

		const patternOrder = project.patternOrder || [0];
		const patterns = this.getPatterns(song, patternOrder);
		if (patterns.length === 0) {
			throw new Error('No patterns found');
		}

		if (ownsTimeline) {
			state.currentPattern = patterns[0];
			timeline.currentPatternOrderIndex = 0;
		} else {
			const index = Math.min(
				Math.max(0, timeline.currentPatternOrderIndex | 0),
				Math.max(0, patterns.length - 1)
			);
			state.currentPattern = patterns[index];
		}

		const frames: SongCaptureFrame[] = [];
		const orderIndices: number[] = [];
		const rowStarts: number[] = [];
		const tick: AyCaptureTick = {
			state,
			patternProcessor,
			audioDriver,
			registerState,
			mixer,
			patterns,
			chipFrequency,
			frames,
			orderIndices,
			rowStarts,
			taymSampleTracker: createTaymSampleCaptureTracker(),
			captureDigiSamples: captureOptions.captureDigiSamples === true,
			songIndex,
			samplesPerInterrupt: Math.max(
				1,
				Math.round(CAPTURE_OUTPUT_SAMPLE_RATE / interruptFrequency)
			),
			instrumentHasSample: modules.instrumentHasSample,
			advanceSamplePosition: modules.advanceSamplePosition
		};

		return {
			tick,
			timeline,
			result: {
				frames,
				orderIndices,
				rowStarts,
				songEnded: false,
				instruments: filteredInstruments as CapturedAySampleInstrument[],
				chipFrequency,
				interruptFrequency,
				isYm
			}
		};
	}

	private leaderPatternRowCount(ticks: AyCaptureTick[]): number {
		const primary = ticks[0]?.state.currentPattern?.length ?? 0;
		if (primary > 0) return primary;
		for (const tick of ticks) {
			const length = tick.state.currentPattern?.length ?? 0;
			if (length > 0) return length;
		}
		return 1;
	}

	async captureSharedAySongs(
		project: Project,
		songIndices: number[],
		modules: PsgExportModules,
		onProgress?: (progress: number, message: string) => void,
		abortSignal?: AbortSignal,
		captureOptions: CaptureRegisterOptions = {}
	): Promise<SongCaptureResult[]> {
		if (songIndices.length === 0) {
			throw new Error('No AY chips to export');
		}

		const interruptFrequency = project.songs[songIndices[0]!]?.interruptFrequency ?? 50;
		for (const songIndex of songIndices) {
			const song = project.songs[songIndex];
			if (!song || song.patterns.length === 0) {
				throw new Error('Song is empty');
			}
			if ((song.interruptFrequency ?? 50) !== interruptFrequency) {
				throw new Error(
					'PSG export requires all AY chips to use the same interrupt frequency'
				);
			}
		}

		const plan = planIndependentPlayback(project, songIndices);
		if (plan) {
			return this.captureIndependentSongs(
				project,
				songIndices,
				plan,
				modules,
				captureOptions,
				onProgress,
				abortSignal
			);
		}

		const patternOrder = project.patternOrder || [0];
		const created: Array<{ tick: AyCaptureTick; result: SongCaptureResult }> = [];
		let sharedTimeline: unknown | null = null;
		for (const songIndex of songIndices) {
			const ownsTimeline = sharedTimeline == null;
			const entry = this.createSharedCaptureTick(
				project,
				songIndex,
				modules,
				captureOptions,
				sharedTimeline,
				ownsTimeline
			);
			if (ownsTimeline) {
				sharedTimeline = entry.timeline;
			}
			created.push({ tick: entry.tick, result: entry.result });
		}

		const ticks = created.map((entry) => entry.tick);
		const leaderSong = project.songs[songIndices[0]!]!;
		const totalRows = Math.max(1, this.calculateTotalRows(leaderSong, patternOrder));
		const ending = await this.captureTicks(
			ticks,
			leaderSong,
			totalRows,
			onProgress,
			abortSignal
		);
		return created.map((entry) => ({ ...entry.result, ...ending }));
	}

	private async captureIndependentSongs(
		project: Project,
		songIndices: number[],
		plan: IndependentPlaybackPlan,
		modules: PsgExportModules,
		captureOptions: CaptureRegisterOptions,
		onProgress?: (progress: number, message: string) => void,
		abortSignal?: AbortSignal
	): Promise<SongCaptureResult[]> {
		const lanes = songIndices.map((songIndex) =>
			this.createSharedCaptureTick(
				projectForSong(project, songIndex),
				songIndex,
				modules,
				captureOptions,
				null,
				true
			)
		);
		const totalTicks = plan.loopStartTick + plan.loopTicks;
		for (let elapsed = 0; elapsed < totalTicks; elapsed++) {
			if (abortSignal?.aborted) throw new Error('Export cancelled');
			if (elapsed % 1000 === 0) {
				onProgress?.(
					50 + (elapsed / totalTicks) * 50,
					`Capturing... ${elapsed}/${totalTicks} frames`
				);
				await new Promise((resolve) => setTimeout(resolve, 0));
			}
			for (const { tick } of lanes) {
				this.pushCaptureFrame(tick);
				if (tick.state.advancePosition()) {
					tick.state.currentPattern =
						tick.patterns[tick.state.timeline.currentPatternOrderIndex];
				}
			}
		}
		return lanes.map(({ result }) => ({ ...result, loopFrame: plan.loopStartTick }));
	}

	async runCaptureWithModules(
		project: Project,
		songIndex: number,
		modules: PsgExportModules,
		onProgress?: (progress: number, message: string) => void,
		abortSignal?: AbortSignal
	): Promise<ArrayBuffer> {
		const capture = await this.captureSongFrames(
			project,
			songIndex,
			modules,
			onProgress,
			abortSignal
		);
		return encodePSG(capture.frames.map((frame) => frame.registers));
	}

	async export(
		project: Project,
		songIndex: number = 0,
		onProgress?: (progress: number, message: string) => void,
		abortSignal?: AbortSignal
	): Promise<void> {
		onProgress?.(0, 'Preparing PSG export...');

		if (abortSignal?.aborted) {
			throw new Error('Export cancelled');
		}

		const aySongIndices = listAySongIndices(project);
		if (aySongIndices.length === 0) {
			throw new Error('Project has no AY chips to export');
		}

		const exportSongIndex = resolveSingleAySongIndex(project, songIndex);
		if (aySongIndices.length === 1) {
			const song = project.songs[exportSongIndex];
			if (!song || song.patterns.length === 0) {
				throw new Error('Song is empty');
			}
		}

		onProgress?.(10, 'Loading processor modules...');
		const { modules } = await loadPsgExportModules();

		try {
			const filename = project.name || 'export';
			const sanitizedFilename = sanitizeFilename(filename);

			if (aySongIndices.length > 1) {
				const zip = new JSZip();
				onProgress?.(20, `Generating ${aySongIndices.length} PSGs...`);
				const captures = await this.captureSharedAySongs(
					project,
					aySongIndices,
					modules,
					onProgress,
					abortSignal
				);
				for (let i = 0; i < captures.length; i++) {
					zip.file(
						`${sanitizedFilename}_ay${i + 1}.psg`,
						encodePSG(captures[i]!.frames.map((frame) => frame.registers))
					);
				}

				if (abortSignal?.aborted) {
					throw new Error('Export cancelled');
				}

				onProgress?.(95, 'Creating ZIP archive...');
				const zipBlob = await zip.generateAsync({ type: 'blob' });

				if (abortSignal?.aborted) {
					throw new Error('Export cancelled');
				}

				onProgress?.(99, 'Downloading...');
				await downloadFile(zipBlob, `${sanitizedFilename}.zip`);
				onProgress?.(100, 'Complete!');
				return;
			}

			onProgress?.(50, 'Initializing capture...');
			const psgBuffer = await this.runCaptureWithModules(
				project,
				exportSongIndex,
				modules,
				onProgress,
				abortSignal
			);

			if (abortSignal?.aborted) {
				throw new Error('Export cancelled');
			}

			onProgress?.(95, 'Encoding PSG file...');
			const blob = new Blob([psgBuffer], { type: 'application/octet-stream' });

			if (abortSignal?.aborted) {
				throw new Error('Export cancelled');
			}

			onProgress?.(99, 'Downloading...');
			await downloadFile(blob, `${sanitizedFilename}.psg`);
			onProgress?.(100, 'Complete!');
		} catch (error) {
			throw error;
		}
	}
}

const psgExportService = new PsgExportService();

interface GeneratePSGBufferOptions {
	modules?: PsgExportModules;
}

export interface GenerateCaptureOptions {
	modules?: PsgExportModules;
	onProgress?: (progress: number, message: string) => void;
	abortSignal?: AbortSignal;
	captureDigiSamples?: boolean;
}

export async function loadPsgExportModules(
	options?: GenerateCaptureOptions
): Promise<{ modules: PsgExportModules; captureDigiSamples: boolean }> {
	const captureDigiSamples = options?.captureDigiSamples === true;
	let modules = options?.modules;
	if (!modules) {
		const baseUrl = import.meta.env.BASE_URL;
		const { default: AyumiState } = await import(`${baseUrl}ay/ayumi-state.js`);
		const { default: TrackerPatternProcessor } = await import(
			`${baseUrl}tracker/tracker-pattern-processor.js`
		);
		const { default: AYAudioDriver } = await import(`${baseUrl}ay/ay-audio-driver.js`);
		const { default: AYChipRegisterState } = await import(
			`${baseUrl}ay/ay-chip-register-state.js`
		);
		const { default: VirtualChannelMixer } = await import(
			`${baseUrl}ay/virtual-channel-mixer.js`
		);
		modules = {
			AyumiState,
			TrackerPatternProcessor,
			AYAudioDriver,
			AYChipRegisterState,
			VirtualChannelMixer
		};
	}
	if (captureDigiSamples && (!modules.instrumentHasSample || !modules.advanceSamplePosition)) {
		const baseUrl = import.meta.env.BASE_URL;
		const samplePlayback = await import(`${baseUrl}ay/ay-sample-playback.js`);
		modules = {
			...modules,
			instrumentHasSample: samplePlayback.instrumentHasSample,
			advanceSamplePosition: samplePlayback.advanceSamplePosition
		};
	}
	return { modules, captureDigiSamples };
}

export async function captureSongRegisterFrames(
	project: Project,
	songIndex: number = 0,
	options?: GenerateCaptureOptions
): Promise<SongCaptureResult> {
	const song = project.songs[songIndex];
	if (!song || song.patterns.length === 0) {
		throw new Error('Song is empty');
	}

	const { modules, captureDigiSamples } = await loadPsgExportModules(options);
	return psgExportService.captureSongFrames(
		project,
		songIndex,
		modules,
		options?.onProgress,
		options?.abortSignal,
		{ captureDigiSamples }
	);
}

export async function generatePSGBuffer(
	project: Project,
	songIndex: number = 0,
	options?: GeneratePSGBufferOptions
): Promise<ArrayBuffer> {
	const capture = await captureSongRegisterFrames(project, songIndex, options);
	return encodePSG(capture.frames.map((frame) => frame.registers));
}

export async function captureSharedAyRegisterFrames(
	project: Project,
	songIndices: number[],
	options?: GenerateCaptureOptions
): Promise<SongCaptureResult[]> {
	if (songIndices.length <= 1) {
		const songIndex = songIndices[0] ?? 0;
		return [await captureSongRegisterFrames(project, songIndex, options)];
	}

	const { modules, captureDigiSamples } = await loadPsgExportModules(options);
	return psgExportService.captureSharedAySongs(
		project,
		songIndices,
		modules,
		options?.onProgress,
		options?.abortSignal,
		{ captureDigiSamples }
	);
}

export async function generateSharedPSGBuffers(
	project: Project,
	songIndices: number[],
	options?: GenerateCaptureOptions
): Promise<ArrayBuffer[]> {
	const captures = await captureSharedAyRegisterFrames(project, songIndices, options);
	return captures.map((capture) => encodePSG(capture.frames.map((frame) => frame.registers)));
}

export async function exportToPSG(
	project: Project,
	songIndex: number = 0,
	onProgress?: (progress: number, message: string) => void,
	abortSignal?: AbortSignal
): Promise<void> {
	try {
		await psgExportService.export(splitChipParts(project), songIndex, onProgress, abortSignal);
	} catch (error) {
		if (error instanceof Error && error.message === 'Export cancelled') {
			onProgress?.(0, 'Export cancelled');
			throw error;
		}
		console.error('Failed to export PSG:', error);
		onProgress?.(0, `Error: ${error instanceof Error ? error.message : 'Unknown error'}`);
		throw error;
	}
}
