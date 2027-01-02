import type { Project } from '../../../models/project';
import type { Song } from '../../../models/song';
import type { VgmHeaderChip } from './vgm-encoder';
import type { VgmSongTimeline } from './vgm-capture-lane';

export type VgmChipIndex = 0 | 1;

export const VGM_FRAME_PRIORITY = 0;
export const VGM_TIMED_PRIORITY = 1;

export type VgmCaptureSlot = {
	getLeaderPatternRowCount(): number;
	runSharedPlaybackQuantum(): void;
	onPatternOrderAdvanced(needsChange: boolean): void;
};

export type VgmCaptureContext = {
	project: Project;
	songIndex: number;
	sharedTimeline: VgmSongTimeline | null;
	patternOrder: number[];
	samplesPerInterrupt: number;
};

export type VgmCaptureLane<TCapture> = {
	slot: VgmCaptureSlot;
	timeline: VgmSongTimeline;
	result: TCapture;
};

export type VgmCaptureSummary = {
	orderIndices: readonly number[];
	rowStarts: readonly number[];
	songEnded: boolean;
};

export type VgmCapturedChip = {
	frames: readonly unknown[];
	chipFrequency: number;
	orderIndices: number[];
};

export type VgmStreamEvent = {
	sample: number;
	priority: number;
	write(commands: number[]): void;
};

export interface VgmChipStream {
	frameEvents(frameIndex: number, frameStart: number, frameEnd: number): VgmStreamEvent[];
}

export interface VgmChipCodec<
	TModules = unknown,
	TCapture extends VgmCapturedChip = VgmCapturedChip
> {
	readonly chipType: string;
	readonly scope?: string;
	readonly systemName: string;
	loadModules(): Promise<TModules>;
	assertDualCompatible(first: Song, second: Song): void;
	createCaptureLane(modules: TModules, context: VgmCaptureContext): VgmCaptureLane<TCapture>;
	finishCapture(result: TCapture, summary: VgmCaptureSummary): void;
	createStream(captures: readonly TCapture[]): VgmChipStream;
	headerChip(captures: readonly TCapture[], songs: readonly Song[]): VgmHeaderChip | null;
}

export type AnyVgmChipCodec = VgmChipCodec<any, any>;

export function vgmCodecScope({ chipType, scope = chipType }: AnyVgmChipCodec): string {
	return scope;
}

export function toVgmChipIndex(index: number): VgmChipIndex {
	return index === 0 ? 0 : 1;
}
