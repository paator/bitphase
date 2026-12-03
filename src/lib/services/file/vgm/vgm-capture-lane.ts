import type { Project } from '../../../models/project';
import { getTotalVirtualChannelCount } from '../../../models/virtual-channels';
import type { VgmCaptureSlot } from './vgm-chip-codec';

const DEFAULT_SPEED = 6;

export const CAPTURE_OUTPUT_SAMPLE_RATE = 44100;

export type CapturePattern = {
	id: number;
	length: number;
	channels?: Array<{
		rows?: Array<{
			note?: { name?: number };
			effects?: Array<{ effect?: number } | null>;
		}>;
	}>;
};

type CaptureSong = {
	patterns: Array<{ id: number }>;
	virtualChannelMap?: Record<number, number>;
	interruptFrequency?: number;
};

export interface VgmSongTimeline {
	currentTick: number;
	currentRow: number;
	currentPatternOrderIndex: number;
	patternOrder: number[];
	intFrequency: number;
	songEnded: boolean;
	advancePosition(leaderPatternLength: number): boolean;
	isLastFrameOfRow(): boolean;
	isSongEndFrame(): boolean;
}

export interface VgmTrackerState {
	readonly timeline: VgmSongTimeline;
	currentPattern: CapturePattern | undefined;
	setPatternOrder(order: number[], loopPointId?: number): void;
	setSpeed(speed: number): void;
	setTempo(tempo: number): void;
}

export interface VgmPatternProcessor<TRegisterState> {
	parsePatternRow(pattern: CapturePattern, row: number, registerState: TRegisterState): void;
	processSpeedTable(): void;
	processTrackerTick(registerState: TRegisterState): void;
}

export type VirtualChannelLayout = {
	virtualChannelMap: Record<number, number>;
	hasVirtual: boolean;
	totalChannelCount: number;
};

export function resolveInterruptFrequency(song: { interruptFrequency?: number }): number {
	return song.interruptFrequency ?? 50;
}

export function resolveVirtualChannelLayout(
	song: CaptureSong,
	hardwareChannelCount: number
): VirtualChannelLayout {
	const virtualChannelMap: Record<number, number> = song.virtualChannelMap ?? {};
	const hasVirtual = Object.values(virtualChannelMap).some((count) => count > 1);
	return {
		virtualChannelMap,
		hasVirtual,
		totalChannelCount: hasVirtual
			? getTotalVirtualChannelCount(hardwareChannelCount, virtualChannelMap)
			: hardwareChannelCount
	};
}

export function patternsInOrder(
	song: CaptureSong,
	patternOrder: number[],
	songIndex: number
): CapturePattern[] {
	const patterns: CapturePattern[] = [];
	for (const patternId of patternOrder) {
		const pattern = song.patterns.find((entry) => entry.id === patternId);
		if (pattern) {
			patterns.push(pattern as CapturePattern);
		}
	}
	if (patterns.length === 0) {
		throw new Error(`No patterns found for song ${songIndex + 1}`);
	}
	return patterns;
}

export function configureTimelineOwner(
	state: VgmTrackerState,
	project: Project,
	patternOrder: number[],
	interruptFrequency: number
): void {
	state.setPatternOrder(patternOrder, project.loopPointId || 0);
	state.setSpeed(project.initialSpeed || DEFAULT_SPEED);
	state.setTempo(project.tempo ?? 0);
	state.timeline.intFrequency = interruptFrequency;
}

export function selectInitialPattern(
	state: VgmTrackerState,
	patterns: CapturePattern[],
	ownsTimeline: boolean
): void {
	const timeline = state.timeline;
	state.currentPattern = patterns[0];
	if (ownsTimeline) {
		timeline.currentPatternOrderIndex = 0;
		return;
	}
	const index = Math.min(
		Math.max(0, timeline.currentPatternOrderIndex | 0),
		Math.max(0, patterns.length - 1)
	);
	state.currentPattern = patterns[index];
}

export function createPatternFollowingSlot<TRegisterState>(
	state: VgmTrackerState,
	patternProcessor: VgmPatternProcessor<TRegisterState>,
	registerState: TRegisterState,
	patterns: CapturePattern[],
	afterTick: () => void
): VgmCaptureSlot {
	return {
		getLeaderPatternRowCount() {
			const length = state.currentPattern?.length ?? 0;
			return length > 0 ? length : 0;
		},
		runSharedPlaybackQuantum() {
			const pattern = state.currentPattern;
			if (!pattern?.length) return;
			const timeline = state.timeline;
			if (timeline.currentTick === 0) {
				patternProcessor.parsePatternRow(pattern, timeline.currentRow, registerState);
				patternProcessor.processSpeedTable();
			}
			patternProcessor.processTrackerTick(registerState);
			afterTick();
		},
		onPatternOrderAdvanced(needsChange) {
			if (!needsChange) return;
			const index = state.timeline.currentPatternOrderIndex;
			if (index < patterns.length) {
				state.currentPattern = patterns[index];
			}
		}
	};
}
