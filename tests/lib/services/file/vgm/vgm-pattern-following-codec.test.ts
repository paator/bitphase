import { describe, expect, it } from 'vitest';
import { Project } from '@/lib/models/project';
import { Pattern, Song } from '@/lib/models/song';
import { AY_CHIP } from '@/lib/chips/ay/core';
import type { VgmSongTimeline, VgmTrackerState } from '@/lib/services/file/vgm/vgm-capture-lane';
import type { VgmChipStream } from '@/lib/services/file/vgm/vgm-chip-codec';
import type { VgmHeaderChip } from '@/lib/services/file/vgm/vgm-encoder';
import {
	PatternFollowingVgmCodec,
	type VgmLanePipeline,
	type VgmLaneSetup
} from '@/lib/services/file/vgm/vgm-pattern-following-codec';

type FakeCapture = { frames: number[]; chipFrequency: number; orderIndices: number[] };

function fakeTimeline(): VgmSongTimeline {
	return {
		currentTick: 0,
		currentRow: 0,
		currentPatternOrderIndex: 3,
		patternOrder: [],
		intFrequency: 0,
		songEnded: false,
		advancePosition: () => false,
		isLastFrameOfRow: () => true,
		isSongEndFrame: () => false
	};
}

class FakeCodec extends PatternFollowingVgmCodec<null, FakeCapture> {
	readonly chipType = 'fake';
	readonly systemName = 'Fake';

	protected hardwareChannelCount(): number {
		return 3;
	}
	readonly calls: string[] = [];

	async loadModules(): Promise<null> {
		return null;
	}

	assertDualCompatible(): void {}

	createStream(): VgmChipStream {
		return { frameEvents: () => [] };
	}

	headerChip(): VgmHeaderChip {
		return { clockOffset: 0, clock: 0, dual: false };
	}

	protected createState(_modules: null, lane: VgmLaneSetup): VgmTrackerState {
		this.calls.push(`state:${lane.sharedTimeline ? 'shared' : 'own'}`);
		const timeline = lane.sharedTimeline ?? fakeTimeline();
		return {
			timeline,
			currentPattern: undefined,
			setPatternOrder: (order) => {
				this.calls.push('timeline-owner');
				timeline.patternOrder = order;
			},
			setSpeed: () => {},
			setTempo: () => {}
		};
	}

	protected createPipeline(
		_modules: null,
		state: VgmTrackerState,
		lane: VgmLaneSetup
	): VgmLanePipeline<FakeCapture> {
		this.calls.push(`pipeline:${state.currentPattern ? 'pattern' : 'no-pattern'}`);
		const frames: number[] = [];
		return {
			patternProcessor: {
				parsePatternRow: () => this.calls.push('row'),
				processSpeedTable: () => {},
				processTrackerTick: () => {}
			},
			registerState: {},
			result: { frames, chipFrequency: lane.interruptFrequency, orderIndices: [] },
			captureFrame: () => frames.push(state.timeline.currentRow)
		};
	}
}

function project(): Project {
	const song = new Song(AY_CHIP.schema);
	song.patterns = [new Pattern(0, 4, AY_CHIP.schema)];
	song.interruptFrequency = 60;
	return new Project('P', 'A', [song], 0, [0], [], {}, [], 1);
}

describe('PatternFollowingVgmCodec', () => {
	it('builds the timeline owner lane in order and captures each tick', () => {
		const codec = new FakeCodec();
		const lane = codec.createCaptureLane(null, {
			project: project(),
			songIndex: 0,
			sharedTimeline: null,
			patternOrder: [0],
			samplesPerInterrupt: 735
		});

		expect(codec.calls).toEqual(['state:own', 'timeline-owner', 'pipeline:no-pattern']);
		expect(lane.timeline.intFrequency).toBe(60);
		expect(lane.timeline.currentPatternOrderIndex).toBe(0);
		expect(lane.slot.getLeaderPatternRowCount()).toBe(4);

		lane.slot.runSharedPlaybackQuantum();
		expect(codec.calls.at(-1)).toBe('row');
		expect(lane.result.frames).toEqual([0]);
		expect(lane.result.chipFrequency).toBe(60);
	});

	it('follows a shared timeline without configuring it', () => {
		const codec = new FakeCodec();
		const shared = fakeTimeline();
		const lane = codec.createCaptureLane(null, {
			project: project(),
			songIndex: 0,
			sharedTimeline: shared,
			patternOrder: [0],
			samplesPerInterrupt: 735
		});

		expect(codec.calls).toEqual(['state:shared', 'pipeline:no-pattern']);
		expect(lane.timeline).toBe(shared);
		expect(shared.currentPatternOrderIndex).toBe(3);
	});

	it('copies the shared order indices when finishing a capture', () => {
		const codec = new FakeCodec();
		const result: FakeCapture = { frames: [], chipFrequency: 0, orderIndices: [] };
		const orderIndices = [0, 0, 1];
		codec.finishCapture(result, { orderIndices, rowStarts: [], songEnded: true });

		expect(result.orderIndices).toEqual([0, 0, 1]);
		expect(result.orderIndices).not.toBe(orderIndices);
	});
});
