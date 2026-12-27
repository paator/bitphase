import type { Song } from '../../../../models/song';
import {
	createOpllPlayer,
	loadOpllRuntimeModules,
	opllClockRate,
	type OpllPlayer,
	type OpllRegisterState,
	type OpllRuntimeModules
} from '../../../../chips/opll/runtime';
import { isOpllDrumMode, opllHardwareChannelCount } from '../../../../chips/opll/schema';
import { OpllRegisterWriter } from '../../../../../../public/opll/opll-register-writer.js';
import type { VgmHeaderChip } from '../vgm-encoder';
import type { VgmTrackerState } from '../vgm-capture-lane';
import {
	VGM_FRAME_PRIORITY,
	VGM_TIMED_PRIORITY,
	type VgmCapturedChip,
	type VgmChipStream,
	type VgmStreamEvent
} from '../vgm-chip-codec';
import {
	PatternFollowingVgmCodec,
	type VgmLanePipeline,
	type VgmLaneSetup
} from '../vgm-pattern-following-codec';

const VGM_HEADER_YM2413_CLOCK = 0x10;
const VGM_CMD_YM2413 = [0x51, 0xa1] as const;

export type OpllCaptureResult = VgmCapturedChip & {
	frames: OpllRegisterState[];
	drumMode: boolean;
};

class OpllVgmChannelWriter {
	private commands: number[] = [];
	private readonly writer: OpllRegisterWriter;

	constructor(command: number, drumMode: boolean) {
		this.writer = new OpllRegisterWriter((register, value) =>
			this.commands.push(command, register, value)
		);
		this.writer.setDrumMode(drumMode);
	}

	private apply(commands: number[], frame: OpllRegisterState): boolean {
		this.commands = commands;
		return this.writer.apply(frame as Parameters<OpllRegisterWriter['apply']>[0]);
	}

	/** One VGM sample is longer than one chip sample, so waiting notes can start one later */
	events(frame: OpllRegisterState, frameStart: number): VgmStreamEvent[] {
		return [
			{
				sample: frameStart,
				priority: VGM_FRAME_PRIORITY,
				write: (commands) => {
					this.writer.clocked();
					this.apply(commands, frame);
				}
			},
			{
				sample: frameStart + 1,
				priority: VGM_TIMED_PRIORITY,
				write: (commands) => {
					this.writer.clocked();
					this.apply(commands, frame);
				}
			}
		];
	}
}

class OpllVgmStream implements VgmChipStream {
	private readonly writers: OpllVgmChannelWriter[];

	constructor(private readonly captures: readonly OpllCaptureResult[]) {
		this.writers = captures.map(
			(capture, index) =>
				new OpllVgmChannelWriter(VGM_CMD_YM2413[index === 0 ? 0 : 1], capture.drumMode)
		);
	}

	frameEvents(frameIndex: number, frameStart: number): VgmStreamEvent[] {
		return this.captures.flatMap((capture, index) => {
			const frame = capture.frames[frameIndex];
			return frame ? this.writers[index]!.events(frame, frameStart) : [];
		});
	}
}

export class OpllVgmCodec extends PatternFollowingVgmCodec<
	OpllRuntimeModules,
	OpllCaptureResult,
	VgmTrackerState,
	OpllRegisterState
> {
	readonly chipType = 'opll';
	readonly systemName = 'YM2413';

	private readonly players = new WeakMap<VgmTrackerState, OpllPlayer>();

	protected hardwareChannelCount(song: Song): number {
		return opllHardwareChannelCount(song);
	}

	loadModules(): Promise<OpllRuntimeModules> {
		const baseUrl = import.meta.env.BASE_URL;
		return loadOpllRuntimeModules((path) => import(/* @vite-ignore */ `${baseUrl}${path}`));
	}

	assertDualCompatible(first: Song, second: Song): void {
		if (opllClockRate(first) !== opllClockRate(second)) {
			throw new Error('VGM dual YM2413 requires matching chip frequencies');
		}
	}

	protected createState(modules: OpllRuntimeModules, lane: VgmLaneSetup): VgmTrackerState {
		const player = createOpllPlayer(
			modules,
			lane.song,
			lane.instruments,
			lane.project.tables,
			lane.sharedTimeline
		);
		const state = player.state as unknown as VgmTrackerState;
		this.players.set(state, player);
		return state;
	}

	protected createPipeline(
		_modules: OpllRuntimeModules,
		state: VgmTrackerState,
		lane: VgmLaneSetup
	): VgmLanePipeline<OpllCaptureResult, OpllRegisterState> {
		const player = this.players.get(state)!;
		const frames: OpllRegisterState[] = [];
		return {
			patternProcessor: player.patternProcessor as unknown as VgmLanePipeline<
				OpllCaptureResult,
				OpllRegisterState
			>['patternProcessor'],
			registerState: player.registerState,
			result: {
				frames,
				orderIndices: [],
				chipFrequency: opllClockRate(lane.song),
				drumMode: isOpllDrumMode(lane.song)
			},
			captureFrame: () => frames.push(player.hardwareState().clone())
		};
	}

	createStream(captures: readonly OpllCaptureResult[]): VgmChipStream {
		return new OpllVgmStream(captures);
	}

	headerChip(captures: readonly OpllCaptureResult[]): VgmHeaderChip {
		return {
			clockOffset: VGM_HEADER_YM2413_CLOCK,
			clock: captures[0]?.chipFrequency ?? 0,
			dual: captures.length > 1
		};
	}
}

export const OPLL_VGM_CODEC = new OpllVgmCodec();
