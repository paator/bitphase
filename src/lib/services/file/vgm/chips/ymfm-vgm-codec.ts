import type { YmfmPlayer } from '../../../../chips/ymfm/player';
import type { YmfmPlayerSource, YmfmRegisterState } from '../../../../chips/ymfm/runtime';
import type { Song } from '../../../../models/song';
import type { VgmTrackerState } from '../vgm-capture-lane';
import {
	VGM_FRAME_PRIORITY,
	VGM_TIMED_PRIORITY,
	type VgmCapturedChip,
	type VgmChipStream,
	type VgmStreamEvent
} from '../vgm-chip-codec';
import { VGM_SAMPLE_RATE, type VgmHeaderChip } from '../vgm-encoder';
import {
	PatternFollowingVgmCodec,
	type VgmLanePipeline,
	type VgmLaneSetup
} from '../vgm-pattern-following-codec';

export type YmfmCaptureResult<RegisterState> = VgmCapturedChip & {
	frames: RegisterState[];
	song: Song;
};

export type VgmRegisterWrite = (register: number, value: number) => void;

export type YmfmVgmRegisterWriter<RegisterState> = {
	clocked(): void;
	apply(frame: RegisterState): boolean;
};

export type YmfmVgmFormat = {
	commands: readonly [first: number, second: number];
	clockOffset: number;
	clockDivider: number;
	initialWrites?: ReadonlyArray<readonly [register: number, value: number]>;
};

class YmfmVgmChipWriter<RegisterState> {
	private commands: number[] = [];
	private pendingWrites: YmfmVgmFormat['initialWrites'];
	private readonly writer: YmfmVgmRegisterWriter<RegisterState>;
	private readonly samplesPerChipClock: number;

	constructor(
		private readonly command: number,
		{ initialWrites, clockDivider }: YmfmVgmFormat,
		chipFrequency: number,
		createWriter: (write: VgmRegisterWrite) => YmfmVgmRegisterWriter<RegisterState>
	) {
		this.pendingWrites = initialWrites;
		this.samplesPerChipClock = Math.ceil((VGM_SAMPLE_RATE * clockDivider) / chipFrequency);
		this.writer = createWriter((register, value) => this.write(register, value));
	}

	private write(register: number, value: number): void {
		this.commands.push(this.command, register, value);
	}

	private apply(commands: number[], frame: RegisterState): void {
		this.commands = commands;
		this.pendingWrites?.forEach(([register, value]) => this.write(register, value));
		this.pendingWrites = undefined;
		this.writer.clocked();
		this.writer.apply(frame);
	}

	events(frame: RegisterState, frameStart: number): VgmStreamEvent[] {
		const write = (commands: number[]) => this.apply(commands, frame);
		return [
			{ sample: frameStart, priority: VGM_FRAME_PRIORITY, write },
			{
				sample: frameStart + this.samplesPerChipClock,
				priority: VGM_TIMED_PRIORITY,
				write
			}
		];
	}
}

export abstract class YmfmVgmCodec<
	Modules,
	RegisterState extends YmfmRegisterState<RegisterState>
> extends PatternFollowingVgmCodec<
	Modules,
	YmfmCaptureResult<RegisterState>,
	VgmTrackerState,
	RegisterState
> {
	private readonly players = new WeakMap<VgmTrackerState, YmfmPlayer<RegisterState>>();

	protected abstract readonly format: YmfmVgmFormat;
	protected abstract clockRate(song: Song): number;
	protected abstract createPlayer(
		modules: Modules,
		source: YmfmPlayerSource
	): YmfmPlayer<RegisterState>;
	protected abstract createWriter(
		write: VgmRegisterWrite,
		song: Song
	): YmfmVgmRegisterWriter<RegisterState>;

	assertDualCompatible(first: Song, second: Song): void {
		if (this.clockRate(first) !== this.clockRate(second)) {
			throw new Error(`VGM dual ${this.systemName} requires matching chip frequencies`);
		}
	}

	protected createState(modules: Modules, lane: VgmLaneSetup): VgmTrackerState {
		const player = this.createPlayer(modules, {
			song: lane.song,
			instruments: lane.instruments,
			tables: lane.project.tables,
			sharedTimeline: lane.sharedTimeline
		});
		const state = player.state as unknown as VgmTrackerState;
		this.players.set(state, player);
		return state;
	}

	protected createPipeline(
		_modules: Modules,
		state: VgmTrackerState,
		{ song }: VgmLaneSetup
	): VgmLanePipeline<YmfmCaptureResult<RegisterState>, RegisterState> {
		type Pipeline = VgmLanePipeline<YmfmCaptureResult<RegisterState>, RegisterState>;
		const player = this.players.get(state)!;
		const frames: RegisterState[] = [];
		return {
			patternProcessor: player.patternProcessor as unknown as Pipeline['patternProcessor'],
			registerState: player.registerState,
			result: { frames, orderIndices: [], chipFrequency: this.clockRate(song), song },
			captureFrame: () => frames.push(player.hardwareState().clone())
		};
	}

	createStream(captures: readonly YmfmCaptureResult<RegisterState>[]): VgmChipStream {
		const { format } = this;
		const writers = captures.map(
			({ song, chipFrequency }, index) =>
				new YmfmVgmChipWriter(
					format.commands[index === 0 ? 0 : 1],
					format,
					chipFrequency,
					(write) => this.createWriter(write, song)
				)
		);
		return {
			frameEvents: (frameIndex, frameStart) =>
				captures.flatMap(({ frames }, index) => {
					const frame = frames[frameIndex];
					return frame ? writers[index]!.events(frame, frameStart) : [];
				})
		};
	}

	headerChip(captures: readonly YmfmCaptureResult<RegisterState>[]): VgmHeaderChip {
		return {
			clockOffset: this.format.clockOffset,
			clock: captures[0]?.chipFrequency ?? 0,
			dual: captures.length > 1
		};
	}
}
