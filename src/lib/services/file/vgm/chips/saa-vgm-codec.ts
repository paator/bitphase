import type { Song } from '../../../../models/song';
import { saaPeriodFromCode } from '../../../../chips/saa/levels';
import { SAA_SAM_CLOCK, resolveSaaTuningTable } from '../../../../chips/saa/schema';
import type { VgmHeaderChip } from '../vgm-encoder';
import { VGM_HEADER_SAA1099_CLOCK } from './saa-vgm-commands';
import {
	appendSaaRegisterDiffs,
	saaRegistersFromState,
	SAA_VGM_REGISTER_COUNT,
	type SaaCaptureResult,
	type SaaVgmFrame
} from './saa-vgm-registers';
import type { VgmSongTimeline, VgmTrackerState } from '../vgm-capture-lane';
import {
	toVgmChipIndex,
	VGM_FRAME_PRIORITY,
	type VgmChipStream,
	type VgmStreamEvent
} from '../vgm-chip-codec';
import {
	PatternFollowingVgmCodec,
	type VgmLanePipeline,
	type VgmLaneSetup
} from '../vgm-pattern-following-codec';

const SAA_HW_CHANNEL_COUNT = 6;

export type SaaVgmModules = {
	SaaState: new (sharedTimeline?: VgmSongTimeline) => any;
	TrackerPatternProcessor: new (
		state: any,
		driver: any,
		port: { postMessage?: (...args: unknown[]) => void }
	) => any;
	SaaAudioDriver: new () => any;
	SaaRegisterState: new (channelCount?: number) => any;
	SaaVirtualChannelMixer: new () => any;
	resolveSaaHardwareState: (
		driver: any,
		mixer: any,
		virtualState: any,
		playbackState: any
	) => any;
	saaPeriodFromCode: (code: number) => number;
};

function resolveSaaChipFrequency(song: { chipFrequency?: number }): number {
	return song.chipFrequency && song.chipFrequency > 0 ? song.chipFrequency : SAA_SAM_CLOCK;
}

class SaaVgmStream implements VgmChipStream {
	private readonly previous: number[][];

	constructor(private readonly captures: readonly SaaCaptureResult[]) {
		this.previous = captures.map(() => new Array(SAA_VGM_REGISTER_COUNT).fill(-1));
	}

	frameEvents(frameIndex: number, frameStart: number): VgmStreamEvent[] {
		const events: VgmStreamEvent[] = [];
		this.captures.forEach((capture, index) => {
			const frame = capture.frames[frameIndex];
			if (!frame) return;
			const chip = toVgmChipIndex(index);
			const previous = this.previous[index]!;
			events.push({
				sample: frameStart,
				priority: VGM_FRAME_PRIORITY,
				write: (commands) =>
					appendSaaRegisterDiffs(
						commands,
						previous,
						frame.registers,
						chip,
						frame.envelopeRetrigger
					)
			});
		});
		return events;
	}
}

export class SaaVgmCodec extends PatternFollowingVgmCodec<SaaVgmModules, SaaCaptureResult> {
	readonly chipType = 'saa';
	readonly systemName = 'SAA1099';

	protected hardwareChannelCount(): number {
		return SAA_HW_CHANNEL_COUNT;
	}

	async loadModules(): Promise<SaaVgmModules> {
		const baseUrl = import.meta.env.BASE_URL;
		const { default: SaaState } = await import(`${baseUrl}saa/saa-state.js`);
		const { default: TrackerPatternProcessor } = await import(
			`${baseUrl}tracker/tracker-pattern-processor.js`
		);
		const { default: SaaAudioDriver, resolveSaaHardwareState } = await import(
			`${baseUrl}saa/saa-audio-driver.js`
		);
		const { default: SaaRegisterState } = await import(`${baseUrl}saa/saa-register-state.js`);
		const { default: SaaVirtualChannelMixer } = await import(
			`${baseUrl}saa/saa-virtual-channel-mixer.js`
		);
		return {
			SaaState,
			TrackerPatternProcessor,
			SaaAudioDriver,
			SaaRegisterState,
			SaaVirtualChannelMixer,
			resolveSaaHardwareState,
			saaPeriodFromCode
		};
	}

	assertDualCompatible(first: Song, second: Song): void {
		if (resolveSaaChipFrequency(first) !== resolveSaaChipFrequency(second)) {
			throw new Error('VGM dual SAA requires matching chip frequencies');
		}
	}

	protected createState(modules: SaaVgmModules, lane: VgmLaneSetup): VgmTrackerState {
		const { song, project, layout, sharedTimeline } = lane;
		const chipFrequency = resolveSaaChipFrequency(song);
		const state = sharedTimeline
			? new modules.SaaState(sharedTimeline)
			: new modules.SaaState();
		const a4Hz = Math.min(880, Math.max(220, Number(song.a4TuningHz ?? 440)));
		const codes = song.tuningTable?.length
			? song.tuningTable
			: resolveSaaTuningTable(chipFrequency, a4Hz);

		state.setClockRate(chipFrequency);
		state.setTuningTable(codes.map((code: number) => modules.saaPeriodFromCode(code)));
		state.setCommandDelayStyle(song.commandDelayStyle);
		state.setInstruments(lane.instruments);
		state.setTables(project.tables);
		if (layout.hasVirtual && typeof state.resizeChannels === 'function') {
			state.resizeChannels(layout.totalChannelCount);
		}
		return state;
	}

	protected createPipeline(
		modules: SaaVgmModules,
		state: VgmTrackerState,
		lane: VgmLaneSetup
	): VgmLanePipeline<SaaCaptureResult> {
		const { song, layout } = lane;
		const audioDriver = new modules.SaaAudioDriver();
		const registerState = new modules.SaaRegisterState(layout.totalChannelCount);
		const mixer = new modules.SaaVirtualChannelMixer();
		if (layout.hasVirtual) {
			mixer.configure(
				layout.virtualChannelMap,
				SAA_HW_CHANNEL_COUNT,
				song.virtualChannelRoles ?? {}
			);
			audioDriver.setVirtualChannelMode((index: number) =>
				mixer.getHardwareChannelIndex(index)
			);
		}
		const frames: SaaVgmFrame[] = [];
		return {
			patternProcessor: new modules.TrackerPatternProcessor(state, audioDriver, {
				postMessage: () => {}
			}),
			registerState,
			result: {
				frames,
				orderIndices: [],
				chipFrequency: resolveSaaChipFrequency(song),
				interruptFrequency: lane.interruptFrequency
			},
			captureFrame: () => {
				frames.push(
					saaRegistersFromState(
						modules.resolveSaaHardwareState(audioDriver, mixer, registerState, state)
					)
				);
			}
		};
	}

	createStream(captures: readonly SaaCaptureResult[]): VgmChipStream {
		return new SaaVgmStream(captures);
	}

	headerChip(captures: readonly SaaCaptureResult[]): VgmHeaderChip {
		return {
			clockOffset: VGM_HEADER_SAA1099_CLOCK,
			clock: captures[0]?.chipFrequency ?? 0,
			dual: captures.length > 1
		};
	}
}

export const SAA_VGM_CODEC = new SaaVgmCodec();
