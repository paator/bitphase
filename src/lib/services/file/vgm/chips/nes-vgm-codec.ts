import type { Song } from '../../../../models/song';
import {
	convertNesRegisterStateToApuRegs,
	createNesLengthReloadTracker,
	readNesDpcmCapture,
	type NesCaptureResult,
	type NesDpcmCapture,
	type NesExportModules
} from '../../nes/nes-register-export';
import type { VgmHeaderChip } from '../vgm-encoder';
import {
	appendNesDpcmTrigger,
	appendNesRegisterDiffs,
	VGM_HEADER_NES_APU_CLOCK
} from './nes-vgm-commands';
import type { VgmTrackerState } from '../vgm-capture-lane';
import {
	toVgmChipIndex,
	VGM_FRAME_PRIORITY,
	type VgmCaptureSummary,
	type VgmChipStream,
	type VgmStreamEvent
} from '../vgm-chip-codec';
import {
	PatternFollowingVgmCodec,
	type VgmLanePipeline,
	type VgmLaneSetup
} from '../vgm-pattern-following-codec';

const NES_DEFAULT_CLOCK = 1789773;
const NES_HW_CHANNEL_COUNT = 5;
const NES_DPCM_CHANNEL = 4;
const NES_VGM_REGISTER_COUNT = 0x16;

class NesVgmStream implements VgmChipStream {
	private readonly previous: number[][];

	constructor(private readonly captures: readonly NesCaptureResult[]) {
		this.previous = captures.map(() => new Array(NES_VGM_REGISTER_COUNT).fill(-1));
	}

	frameEvents(frameIndex: number, frameStart: number): VgmStreamEvent[] {
		const events: VgmStreamEvent[] = [];
		this.captures.forEach((capture, index) => {
			const registers = capture.frames[frameIndex];
			if (!registers) return;
			const chip = toVgmChipIndex(index);
			const previous = this.previous[index]!;
			const dpcm = capture.dpcmFrames?.[frameIndex] ?? null;
			const lengthReloads = capture.lengthReloads?.[frameIndex] ?? [];
			events.push({
				sample: frameStart,
				priority: VGM_FRAME_PRIORITY,
				write: (commands) => {
					if (dpcm?.retrigger) {
						appendNesDpcmTrigger(commands, previous, registers, chip, dpcm.bytes);
					}
					appendNesRegisterDiffs(commands, previous, registers, chip, lengthReloads);
				}
			});
		});
		return events;
	}
}

export class NesVgmCodec extends PatternFollowingVgmCodec<NesExportModules, NesCaptureResult> {
	readonly chipType = 'nes';
	readonly systemName = 'NES';

	protected hardwareChannelCount(): number {
		return NES_HW_CHANNEL_COUNT;
	}

	async loadModules(): Promise<NesExportModules> {
		const baseUrl = import.meta.env.BASE_URL;
		const { default: NesState } = await import(`${baseUrl}nes/nes-state.js`);
		const { default: TrackerPatternProcessor } = await import(
			`${baseUrl}tracker/tracker-pattern-processor.js`
		);
		const { default: NesAudioDriver } = await import(`${baseUrl}nes/nes-audio-driver.js`);
		const { default: NesChipRegisterState } = await import(
			`${baseUrl}nes/nes-chip-register-state.js`
		);
		const { default: NesVirtualChannelMixer } = await import(
			`${baseUrl}nes/nes-virtual-channel-mixer.js`
		);
		return {
			NesState,
			TrackerPatternProcessor,
			NesAudioDriver,
			NesChipRegisterState,
			NesVirtualChannelMixer
		};
	}

	assertDualCompatible(first: Song, second: Song): void {
		if (
			(first.chipFrequency ?? NES_DEFAULT_CLOCK) !==
			(second.chipFrequency ?? NES_DEFAULT_CLOCK)
		) {
			throw new Error('VGM dual NES requires matching chip frequencies');
		}
	}

	protected createState(modules: NesExportModules, lane: VgmLaneSetup): VgmTrackerState {
		const { song, project, layout, sharedTimeline } = lane;
		const state = sharedTimeline
			? new modules.NesState(sharedTimeline)
			: new modules.NesState();
		state.setTuningTable(song.tuningTable);
		state.setCommandDelayStyle(song.commandDelayStyle);
		state.setInstruments(lane.instruments);
		state.setTables(project.tables);
		if (
			typeof state.resizeChannels === 'function' &&
			layout.totalChannelCount !== NES_HW_CHANNEL_COUNT
		) {
			state.resizeChannels(layout.totalChannelCount);
		}
		return state;
	}

	protected createPipeline(
		modules: NesExportModules,
		state: VgmTrackerState,
		lane: VgmLaneSetup
	): VgmLanePipeline<NesCaptureResult> {
		const { song, layout } = lane;
		const audioDriver = new modules.NesAudioDriver();
		if (typeof audioDriver.resizeChannels === 'function') {
			audioDriver.resizeChannels(layout.totalChannelCount);
		}
		const registerState = new modules.NesChipRegisterState(layout.totalChannelCount);
		const mixer = new modules.NesVirtualChannelMixer();
		if (layout.hasVirtual) {
			mixer.configure(layout.virtualChannelMap, NES_HW_CHANNEL_COUNT);
		}
		const patternProcessor = new modules.TrackerPatternProcessor(state, audioDriver, {
			postMessage: () => {}
		});
		const lengthReloadTracker = createNesLengthReloadTracker();
		const frames: number[][] = [];
		const dpcmFrames: Array<NesDpcmCapture | null> = [];
		const lengthReloads: number[][] = [];
		return {
			patternProcessor,
			registerState,
			result: {
				frames,
				dpcmFrames,
				lengthReloads,
				orderIndices: [],
				chipFrequency: song.chipFrequency ?? NES_DEFAULT_CLOCK,
				interruptFrequency: lane.interruptFrequency,
				songEnded: false
			},
			captureFrame: () => {
				audioDriver.advancePulseWidthTable(state);
				audioDriver.advanceSweepTable(state);
				audioDriver.advanceDeltaCounterTable(state);
				audioDriver.syncSweepTableRegisterState(state, registerState);
				const stateToConvert = mixer.hasVirtualChannels()
					? mixer.merge(registerState, state)
					: registerState;
				frames.push(convertNesRegisterStateToApuRegs(stateToConvert));
				dpcmFrames.push(readNesDpcmCapture(stateToConvert.channels?.[NES_DPCM_CHANNEL]));
				lengthReloads.push(lengthReloadTracker(stateToConvert));
			}
		};
	}

	override finishCapture(result: NesCaptureResult, summary: VgmCaptureSummary): void {
		super.finishCapture(result, summary);
		result.songEnded = summary.songEnded;
	}

	createStream(captures: readonly NesCaptureResult[]): VgmChipStream {
		return new NesVgmStream(captures);
	}

	headerChip(captures: readonly NesCaptureResult[]): VgmHeaderChip {
		return {
			clockOffset: VGM_HEADER_NES_APU_CLOCK,
			clock: captures[0]?.chipFrequency ?? 0,
			dual: captures.length > 1
		};
	}
}

export const NES_VGM_CODEC = new NesVgmCodec();
