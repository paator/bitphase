import type { Project } from '../../../models/project';
import {
	CAPTURE_OUTPUT_SAMPLE_RATE,
	resolveInterruptFrequency,
	type VgmSongTimeline
} from './vgm-capture-lane';
import type {
	AnyVgmChipCodec,
	VgmCapturedChip,
	VgmCaptureSlot,
	VgmChipCodec
} from './vgm-chip-codec';
import { sortPlaySlotsForQuantum } from '../../../../../public/tracker/shared-playback-orchestrator.js';

const MAX_TICKS = 1_000_000;

export type VgmChipSelection = {
	codec: AnyVgmChipCodec;
	songIndices: number[];
};

export type VgmChipCapture = VgmChipSelection & {
	captures: VgmCapturedChip[];
};

export type VgmProjectCapture = {
	chips: VgmChipCapture[];
	interruptFrequency: number;
	orderIndices: number[];
	songEnded: boolean;
};

export type VgmProjectCaptureOptions = {
	onProgress?: (progress: number, message: string) => void;
	abortSignal?: AbortSignal;
	modules?: Readonly<Record<string, unknown>>;
};

type OrderedLane = {
	chip: VgmChipCapture;
	modules: unknown;
	songIndex: number;
	laneIndex: number;
};

export function capturesFor<TCapture extends VgmCapturedChip>(
	captured: VgmProjectCapture,
	codec: VgmChipCodec<any, TCapture>
): TCapture[] {
	const chip = captured.chips.find((entry) => entry.codec.chipType === codec.chipType);
	return (chip?.captures ?? []) as TCapture[];
}

function calculateTotalRows(
	song: { patterns: Array<{ id: number; length: number }> },
	patternOrder: number[]
): number {
	let totalRows = 0;
	for (const patternId of patternOrder) {
		const pattern = song.patterns.find((entry) => entry.id === patternId);
		if (pattern) {
			totalRows += pattern.length;
		}
	}
	return totalRows;
}

function assertCompatibleInterruptFrequencies(project: Project, songIndices: number[]): number {
	const songs = songIndices.map((index) => {
		const song = project.songs[index];
		if (!song || song.patterns.length === 0) {
			throw new Error(`Song ${index + 1} is empty`);
		}
		return song;
	});

	const interruptFrequency = resolveInterruptFrequency(songs[0]!);
	for (const song of songs) {
		if (resolveInterruptFrequency(song) !== interruptFrequency) {
			throw new Error('Shared export requires all songs to use the same interrupt frequency');
		}
	}

	return interruptFrequency;
}

function assertCompatibleExportSongs(project: Project, selections: VgmChipSelection[]): number {
	const interruptFrequency = assertCompatibleInterruptFrequencies(
		project,
		selections.flatMap((selection) => selection.songIndices)
	);
	for (const { codec, songIndices } of selections) {
		if (songIndices.length > 1) {
			codec.assertDualCompatible(
				project.songs[songIndices[0]!]!,
				project.songs[songIndices[1]!]!
			);
		}
	}
	return interruptFrequency;
}

function throwIfAborted(options: VgmProjectCaptureOptions | undefined): void {
	if (options?.abortSignal?.aborted) {
		throw new Error('Export cancelled');
	}
}

export async function captureVgmProject(
	project: Project,
	selections: VgmChipSelection[],
	options?: VgmProjectCaptureOptions
): Promise<VgmProjectCapture> {
	const active = selections.filter((selection) => selection.songIndices.length > 0);
	if (active.length === 0) {
		throw new Error('No songs with a VGM-compatible chip to export');
	}

	const interruptFrequency = assertCompatibleExportSongs(project, active);
	const patternOrder = project.patternOrder || [0];
	const samplesPerInterrupt = Math.max(
		1,
		Math.round(CAPTURE_OUTPUT_SAMPLE_RATE / interruptFrequency)
	);

	options?.onProgress?.(10, 'Loading capture modules...');
	const chips: VgmChipCapture[] = [];
	const lanes: OrderedLane[] = [];
	for (const selection of active) {
		const modules =
			options?.modules?.[selection.codec.chipType] ?? (await selection.codec.loadModules());
		const chip: VgmChipCapture = {
			...selection,
			captures: new Array(selection.songIndices.length)
		};
		chips.push(chip);
		selection.songIndices.forEach((songIndex, laneIndex) =>
			lanes.push({ chip, modules, songIndex, laneIndex })
		);
	}
	lanes.sort((a, b) => a.songIndex - b.songIndex);

	throwIfAborted(options);

	const slots: VgmCaptureSlot[] = [];
	let sharedTimeline: VgmSongTimeline | null = null;
	for (const lane of lanes) {
		const created = lane.chip.codec.createCaptureLane(lane.modules, {
			project,
			songIndex: lane.songIndex,
			sharedTimeline,
			patternOrder,
			samplesPerInterrupt
		});
		sharedTimeline ??= created.timeline;
		lane.chip.captures[lane.laneIndex] = created.result;
		slots.push(created.slot);
	}

	if (!sharedTimeline) {
		throw new Error('Shared timeline was not initialized');
	}

	const timeline: VgmSongTimeline = sharedTimeline;
	const leaderSong = project.songs[lanes[0]!.songIndex]!;
	const totalRows = Math.max(1, calculateTotalRows(leaderSong, patternOrder));
	const orderIndices: number[] = [];
	const rowStarts: number[] = [];

	options?.onProgress?.(50, 'Capturing shared timeline...');
	let totalTicks = 0;
	let lastProgressUpdate = 0;
	let lastProgressTime = Date.now();

	while (totalTicks < MAX_TICKS) {
		throwIfAborted(options);

		const now = Date.now();
		if (
			(totalTicks - lastProgressUpdate >= 1000 || now - lastProgressTime >= 100) &&
			totalTicks > 0
		) {
			let currentRow = 0;
			for (let i = 0; i < timeline.currentPatternOrderIndex; i++) {
				const patternId = timeline.patternOrder[i];
				const pattern = leaderSong.patterns.find((entry) => entry.id === patternId);
				if (pattern) {
					currentRow += pattern.length;
				}
			}
			currentRow += timeline.currentRow;
			options?.onProgress?.(
				50 + (currentRow / totalRows) * 35,
				`Capturing... ${currentRow}/${totalRows} rows`
			);
			lastProgressUpdate = totalTicks;
			lastProgressTime = now;
			await new Promise((resolve) => setTimeout(resolve, 0));
		}

		const leaderLen = (() => {
			const primary = slots[0]?.getLeaderPatternRowCount() ?? 0;
			if (primary > 0) return primary;
			for (const slot of slots) {
				const length = slot.getLeaderPatternRowCount();
				if (length > 0) return length;
			}
			return 1;
		})();

		if (timeline.currentTick === 0) {
			rowStarts.push(orderIndices.length);
		}
		const playbackSlots = sortPlaySlotsForQuantum(
			slots.map((slot, index) => ({
				chipIndex: lanes[index]!.songIndex,
				runSharedPlaybackQuantum: () => slot.runSharedPlaybackQuantum()
			}))
		);
		for (const slot of playbackSlots) {
			slot.runSharedPlaybackQuantum();
		}
		orderIndices.push(timeline.currentPatternOrderIndex);

		const isLastPattern = timeline.currentPatternOrderIndex >= timeline.patternOrder.length - 1;
		const isLastRow = timeline.currentRow >= leaderLen - 1;
		const isLastTick = timeline.isLastFrameOfRow();
		if (!timeline.isSongEndFrame() && isLastPattern && isLastRow && isLastTick) {
			break;
		}

		const needsOrderWrap = timeline.advancePosition(leaderLen);
		if (timeline.songEnded) {
			break;
		}
		for (const slot of slots) {
			slot.onPatternOrderAdvanced(needsOrderWrap);
		}

		totalTicks++;
	}

	const summary = { orderIndices, rowStarts, songEnded: timeline.songEnded };
	for (const chip of chips) {
		for (const result of chip.captures) {
			chip.codec.finishCapture(result, summary);
		}
	}

	return {
		chips,
		interruptFrequency,
		orderIndices,
		songEnded: timeline.songEnded
	};
}
