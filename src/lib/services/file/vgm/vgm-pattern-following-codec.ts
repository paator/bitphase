import type { Project } from '../../../models/project';
import type { Instrument, Song } from '../../../models/song';
import { filterInstrumentsForChip } from '../../instrument/instrument-filter';
import type { VgmHeaderChip } from './vgm-encoder';
import {
	configureTimelineOwner,
	createPatternFollowingSlot,
	patternsInOrder,
	resolveInterruptFrequency,
	resolveVirtualChannelLayout,
	selectInitialPattern,
	type VgmPatternProcessor,
	type VgmSongTimeline,
	type VgmTrackerState,
	type VirtualChannelLayout
} from './vgm-capture-lane';
import type {
	VgmCaptureContext,
	VgmCaptureLane,
	VgmCaptureSummary,
	VgmCapturedChip,
	VgmChipCodec,
	VgmChipStream
} from './vgm-chip-codec';

export type VgmLaneSetup = {
	project: Project;
	song: Song;
	songIndex: number;
	sharedTimeline: VgmSongTimeline | null;
	layout: VirtualChannelLayout;
	interruptFrequency: number;
	samplesPerInterrupt: number;
	instruments: Instrument[];
};

export type VgmLanePipeline<TCapture, TRegisterState = unknown> = {
	patternProcessor: VgmPatternProcessor<TRegisterState>;
	registerState: TRegisterState;
	result: TCapture;
	captureFrame(): void;
};

export abstract class PatternFollowingVgmCodec<
	TModules,
	TCapture extends VgmCapturedChip,
	TState extends VgmTrackerState = VgmTrackerState,
	TRegisterState = unknown
> implements VgmChipCodec<TModules, TCapture>
{
	abstract readonly chipType: string;
	readonly scope?: string;
	abstract readonly systemName: string;
	protected abstract hardwareChannelCount(song: Song): number;

	abstract loadModules(): Promise<TModules>;
	abstract assertDualCompatible(first: Song, second: Song): void;
	abstract createStream(captures: readonly TCapture[]): VgmChipStream;
	abstract headerChip(
		captures: readonly TCapture[],
		songs: readonly Song[]
	): VgmHeaderChip | null;

	protected abstract createState(modules: TModules, lane: VgmLaneSetup): TState;

	protected abstract createPipeline(
		modules: TModules,
		state: TState,
		lane: VgmLaneSetup
	): VgmLanePipeline<TCapture, TRegisterState>;

	createCaptureLane(modules: TModules, context: VgmCaptureContext): VgmCaptureLane<TCapture> {
		const { project, songIndex, sharedTimeline, patternOrder, samplesPerInterrupt } = context;
		const song = project.songs[songIndex]!;
		const ownsTimeline = sharedTimeline == null;
		const lane: VgmLaneSetup = {
			project,
			song,
			songIndex,
			sharedTimeline,
			layout: resolveVirtualChannelLayout(song, this.hardwareChannelCount(song)),
			interruptFrequency: resolveInterruptFrequency(song),
			samplesPerInterrupt,
			instruments: filterInstrumentsForChip(project.instruments, this.chipType, songIndex)
		};
		const patterns = patternsInOrder(song, patternOrder, songIndex);

		const state = this.createState(modules, lane);
		if (ownsTimeline) {
			configureTimelineOwner(state, project, patternOrder, lane.interruptFrequency);
		}
		const pipeline = this.createPipeline(modules, state, lane);
		selectInitialPattern(state, patterns, ownsTimeline);

		return {
			slot: createPatternFollowingSlot(
				state,
				pipeline.patternProcessor,
				pipeline.registerState,
				patterns,
				pipeline.captureFrame
			),
			timeline: state.timeline,
			result: pipeline.result
		};
	}

	finishCapture(result: TCapture, summary: VgmCaptureSummary): void {
		result.orderIndices = [...summary.orderIndices];
	}
}
