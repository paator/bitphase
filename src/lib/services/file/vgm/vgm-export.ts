import type { Project } from '../../../models/project';
import type { Song } from '../../../models/song';
import { DEFAULT_CHIP_TYPE } from '../../../chips/chip-registration';
import { splitChipParts } from '../split-chip-parts';
import { downloadFile, sanitizeFilename } from '../../../utils/file-download';
import { appendWait, encodeVgm, samplesPerInterrupt, VGM_HEADER_SIZE } from './vgm-encoder';
import { vgmCodecScope, type VgmStreamEvent } from './vgm-chip-codec';
import { unsupportedVgmScopes, VGM_CHIP_CODECS, VGM_MAX_CHIPS_PER_TYPE } from './vgm-chip-codecs';
import {
	captureVgmProject,
	type VgmChipSelection,
	type VgmProjectCapture,
	type VgmProjectCaptureOptions
} from './vgm-shared-capture';

function songScope({ settingsScope = DEFAULT_CHIP_TYPE }: Song): string {
	return settingsScope;
}

function songIndicesForScope(project: Project, scope: string): number[] {
	return project.songs.flatMap((song, index) => (songScope(song) === scope ? [index] : []));
}

function selectVgmChips(project: Project): VgmChipSelection[] {
	const unsupported = unsupportedVgmScopes(project.songs.map(songScope));
	if (unsupported.length > 0) {
		throw new Error(`VGM export does not support chip "${unsupported[0]}"`);
	}
	const selections = VGM_CHIP_CODECS.map((codec) => ({
		codec,
		songIndices: songIndicesForScope(project, vgmCodecScope(codec))
	}));
	if (selections.every((selection) => selection.songIndices.length === 0)) {
		throw new Error('No VGM-compatible chips to export');
	}
	if (selections.some((selection) => selection.songIndices.length > VGM_MAX_CHIPS_PER_TYPE)) {
		throw new Error(`VGM supports at most ${VGM_MAX_CHIPS_PER_TYPE} chips of the same type`);
	}
	return selections;
}

function findLoopFrameIndex(
	orderIndices: number[] | undefined,
	loopPointId: number,
	patternOrderLength: number
): number | null {
	if (
		!orderIndices ||
		loopPointId < 0 ||
		loopPointId >= patternOrderLength ||
		orderIndices.length === 0
	) {
		return null;
	}
	const index = orderIndices.findIndex((orderIndex) => orderIndex === loopPointId);
	return index >= 0 ? index : null;
}

function emitStreamEvents(
	commands: number[],
	events: VgmStreamEvent[],
	fromSample: number,
	toSample: number
): void {
	events.sort((a, b) => a.sample - b.sample || a.priority - b.priority);

	let cursor = fromSample;
	for (const event of events) {
		const at = Math.min(Math.max(event.sample, fromSample), toSample);
		const wait = Math.round(at - cursor);
		if (wait > 0) {
			appendWait(commands, wait);
			cursor += wait;
		}
		event.write(commands);
	}

	const tail = Math.round(toSample - cursor);
	if (tail > 0) {
		appendWait(commands, tail);
	}
}

export function encodeCapturedVgm(project: Project, captured: VgmProjectCapture): ArrayBuffer {
	const chips = captured.chips.filter((chip) => chip.captures.length > 0);
	const streams = chips.map((chip) => chip.codec.createStream(chip.captures));
	const interruptFrequency = captured.interruptFrequency;
	const waitSamples = samplesPerInterrupt(interruptFrequency);
	const frameCount = Math.max(
		0,
		...chips.flatMap((chip) => chip.captures.map((capture) => capture.frames.length))
	);
	const patternOrder = project.patternOrder || [0];
	const loopFrameIndex = captured.songEnded
		? null
		: (captured.loopFrame ??
			findLoopFrameIndex(captured.orderIndices, project.loopPointId, patternOrder.length));

	const systemNames = [...new Set(chips.map((chip) => chip.codec.systemName))];

	const commands: number[] = [];
	let totalSamples = 0;
	let loopDataOffset: number | undefined;
	let samplesBeforeLoop = 0;

	for (let frame = 0; frame < frameCount; frame++) {
		if (loopFrameIndex === frame) {
			loopDataOffset = VGM_HEADER_SIZE + commands.length;
			samplesBeforeLoop = totalSamples;
		}
		const frameStart = totalSamples;
		const frameEnd = totalSamples + waitSamples;
		const events = streams.flatMap((stream) => stream.frameEvents(frame, frameStart, frameEnd));
		emitStreamEvents(commands, events, frameStart, frameEnd);
		totalSamples = frameEnd;
	}

	const loopSamples = loopDataOffset != null ? totalSamples - samplesBeforeLoop : undefined;

	return encodeVgm({
		chips: chips.flatMap(
			(chip) =>
				chip.codec.headerChip(
					chip.captures,
					chip.songIndices.flatMap((index) => project.songs[index] ?? [])
				) ?? []
		),
		totalSamples,
		loopDataOffset,
		loopSamples: loopSamples != null && loopSamples > 0 ? loopSamples : undefined,
		rateHz: interruptFrequency,
		commands: Uint8Array.from(commands),
		gd3: {
			trackName: project.name || 'Untitled',
			author: project.author || '',
			systemName: systemNames.length > 1 ? 'Multi-chip' : (systemNames[0] ?? ''),
			converter: 'bitphase'
		}
	});
}

export async function generateVgmBuffer(
	source: Project,
	options?: VgmProjectCaptureOptions
): Promise<ArrayBuffer> {
	options?.onProgress?.(0, 'Preparing VGM export...');

	const project = splitChipParts(source);
	const selections = selectVgmChips(project);

	if (options?.abortSignal?.aborted) {
		throw new Error('Export cancelled');
	}

	const captured = await captureVgmProject(project, selections, options);

	options?.onProgress?.(85, 'Encoding VGM...');
	return encodeCapturedVgm(project, captured);
}

export async function exportToVGM(
	project: Project,
	_songIndex: number = 0,
	onProgress?: (progress: number, message: string) => void,
	abortSignal?: AbortSignal
): Promise<void> {
	try {
		const buffer = await generateVgmBuffer(project, { onProgress, abortSignal });

		if (abortSignal?.aborted) {
			throw new Error('Export cancelled');
		}

		onProgress?.(99, 'Downloading...');
		const filename = `${sanitizeFilename(project.name || 'export')}.vgm`;
		await downloadFile(
			new Blob([new Uint8Array(buffer)], { type: 'application/octet-stream' }),
			filename
		);
		onProgress?.(100, 'Complete!');
	} catch (error) {
		if (error instanceof Error && error.message === 'Export cancelled') {
			onProgress?.(0, 'Export cancelled');
			throw error;
		}
		console.error('Failed to export VGM:', error);
		onProgress?.(0, `Error: ${error instanceof Error ? error.message : 'Unknown error'}`);
		throw error;
	}
}
