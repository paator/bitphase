import { itemsForSong } from '../../../../utils/song-bank';
import type { Song } from '../../../../models/song';
import {
	convertRegisterStateToAYRegisters,
	extractHardwareEnvFmStates,
	extractHardwareFmStates,
	extractHardwareSampleStates,
	extractHardwareSidStates,
	extractHardwareSyncBuzzerStates,
	TONE_CHANNELS,
	type CapturedAySampleInstrument,
	type SongCaptureFrame
} from '../../ay/ay-export-utils';
import type { PsgExportModules, SongCaptureResult } from '../../ay/psg-export';
import type { VgmHeaderChip } from '../vgm-encoder';
import { PT3_MODE_SETTING, ayIsYmChip, ayStMixing } from '../../../../chips/ay/song-settings';
import {
	appendAyWrite,
	resolveVgmAyType,
	VGM_HEADER_AY8910_CLOCK,
	VGM_HEADER_AY8910_TYPE
} from './ay-vgm-commands';
import {
	collectOwnedAyRegisters,
	createAyTimerRuntime,
	expandAyFrameTimerWrites,
	type AyTimedWrite,
	type AyTimerRuntime
} from './ay-vgm-timers';
import { expandAyFrameSampleWrites } from './ay-vgm-samples';
import { CAPTURE_OUTPUT_SAMPLE_RATE } from '../vgm-capture-lane';
import type { AyAudioDriver, AyTrackerState } from '../../../../chips/ay/tracker-runtime';
import {
	toVgmChipIndex,
	VGM_FRAME_PRIORITY,
	VGM_TIMED_PRIORITY,
	type VgmCaptureSummary,
	type VgmChipIndex,
	type VgmChipStream,
	type VgmStreamEvent
} from '../vgm-chip-codec';
import {
	PatternFollowingVgmCodec,
	type VgmLanePipeline,
	type VgmLaneSetup
} from '../vgm-pattern-following-codec';

const AY_DEFAULT_CLOCK = 1773400;
const AY_VGM_REGISTER_COUNT = 14;

type AyCaptureState = AyTrackerState;

function resolveSongAyType(song: Song): number {
	return resolveVgmAyType(song.chipVariant, ayStMixing(song));
}

function advanceAyDigiSamples(
	state: AyTrackerState,
	audioDriver: AyAudioDriver,
	modules: PsgExportModules,
	samplesPerInterrupt: number
): void {
	const instrumentHasSample = modules.instrumentHasSample;
	const advanceSamplePosition = modules.advanceSamplePosition;
	if (!instrumentHasSample || !advanceSamplePosition) {
		return;
	}
	for (let channelIndex = 0; channelIndex < state.channelInstruments.length; channelIndex++) {
		if (state.channelMuted?.[channelIndex]) continue;
		if (!state.channelSoundEnabled?.[channelIndex]) continue;
		const instrumentIndex = state.channelInstruments[channelIndex];
		const instrument = instrumentIndex >= 0 ? state.instruments[instrumentIndex] : null;
		if (!instrumentHasSample(instrument)) continue;
		const effectiveTone = audioDriver.getEffectiveTone(state, channelIndex);
		if (effectiveTone <= 0) continue;
		for (let sampleIndex = 0; sampleIndex < samplesPerInterrupt; sampleIndex++) {
			const playback = advanceSamplePosition(
				state,
				channelIndex,
				instrument,
				CAPTURE_OUTPUT_SAMPLE_RATE,
				effectiveTone
			);
			if (!playback.active) {
				state.channelSoundEnabled[channelIndex] = false;
				break;
			}
		}
	}
}

type AyRegisterAppend = (commands: number[], register: number, value: number) => void;

function applyAyRegisterDiffs(
	commands: number[],
	previous: number[],
	registers: number[],
	append: AyRegisterAppend,
	skipRegisters: Set<number>
): void {
	const length = Math.min(previous.length, registers.length);
	for (let i = 0; i < length; i++) {
		if (skipRegisters.has(i)) {
			continue;
		}
		if (previous[i] !== registers[i]) {
			append(commands, i, registers[i]!);
			previous[i] = registers[i]!;
		}
	}
}

function applyAyTimedWrite(
	commands: number[],
	previous: number[],
	write: AyTimedWrite,
	append: AyRegisterAppend
): void {
	if (previous[write.register] === write.value) {
		return;
	}
	append(commands, write.register, write.value);
	previous[write.register] = write.value;
}

class AyVgmStream implements VgmChipStream {
	private readonly previous: number[][];
	private readonly timers: AyTimerRuntime[];

	constructor(
		private readonly captures: readonly SongCaptureResult[],
		private readonly appends: readonly AyRegisterAppend[]
	) {
		this.previous = captures.map(() => new Array(AY_VGM_REGISTER_COUNT).fill(-1));
		this.timers = captures.map(() => createAyTimerRuntime());
	}

	frameEvents(frameIndex: number, frameStart: number, frameEnd: number): VgmStreamEvent[] {
		const events: VgmStreamEvent[] = [];
		this.captures.forEach((capture, index) => {
			const frame = capture.frames[frameIndex];
			if (!frame) return;
			const append = this.appends[index]!;
			const previous = this.previous[index]!;
			const skipRegisters = collectOwnedAyRegisters(frame);
			events.push({
				sample: frameStart,
				priority: VGM_FRAME_PRIORITY,
				write: (commands) =>
					applyAyRegisterDiffs(commands, previous, frame.registers, append, skipRegisters)
			});
			const timedWrites = [
				...expandAyFrameTimerWrites(
					frame,
					this.timers[index]!,
					capture.chipFrequency,
					frameStart,
					frameEnd
				),
				...expandAyFrameSampleWrites(
					frame,
					capture.instruments,
					capture.chipFrequency,
					capture.isYm,
					frameStart,
					frameEnd
				)
			];
			for (const timed of timedWrites) {
				events.push({
					sample: timed.sample,
					priority: VGM_TIMED_PRIORITY,
					write: (commands) => applyAyTimedWrite(commands, previous, timed, append)
				});
			}
		});
		return events;
	}
}

export class AyVgmCodec extends PatternFollowingVgmCodec<
	PsgExportModules,
	SongCaptureResult,
	AyCaptureState
> {
	readonly chipType = 'ay';
	readonly systemName: string = 'AY-3-8910';

	protected hardwareChannelCount(): number {
		return TONE_CHANNELS;
	}

	async loadModules(): Promise<PsgExportModules> {
		const baseUrl = import.meta.env.BASE_URL;
		const { default: AyumiState } = await import(`${baseUrl}ay/ayumi-state.js`);
		const { default: TrackerPatternProcessor } = await import(
			`${baseUrl}tracker/tracker-pattern-processor.js`
		);
		const { default: AYAudioDriver } = await import(`${baseUrl}ay/ay-audio-driver.js`);
		const { default: AYChipRegisterState } = await import(
			`${baseUrl}ay/ay-chip-register-state.js`
		);
		const { default: VirtualChannelMixer } = await import(
			`${baseUrl}ay/virtual-channel-mixer.js`
		);
		const samplePlayback = await import(`${baseUrl}ay/ay-sample-playback.js`);
		return {
			AyumiState,
			TrackerPatternProcessor,
			AYAudioDriver,
			AYChipRegisterState,
			VirtualChannelMixer,
			instrumentHasSample: samplePlayback.instrumentHasSample,
			advanceSamplePosition: samplePlayback.advanceSamplePosition
		};
	}

	assertDualCompatible(first: Song, second: Song): void {
		if (
			(first.chipFrequency ?? AY_DEFAULT_CLOCK) !== (second.chipFrequency ?? AY_DEFAULT_CLOCK)
		) {
			throw new Error('VGM dual AY requires matching chip frequencies');
		}
		if (resolveSongAyType(first) !== resolveSongAyType(second)) {
			throw new Error('VGM dual AY requires matching chip type (AY / YM)');
		}
	}

	protected createState(modules: PsgExportModules, lane: VgmLaneSetup): AyCaptureState {
		const { song, project, layout, sharedTimeline } = lane;
		const chipFrequency = song.chipFrequency ?? AY_DEFAULT_CLOCK;
		const isYm = ayIsYmChip(song, AY_DEFAULT_CLOCK);
		const state = sharedTimeline
			? new modules.AyumiState(layout.totalChannelCount, sharedTimeline)
			: new modules.AyumiState(layout.totalChannelCount);

		state.envelopePitchDithering = song.getSetting('envelopePitchDithering') === true;
		state.pt3Mode = song.getSetting(PT3_MODE_SETTING) === true;
		state.setTuningTable(song.tuningTable);
		state.setCommandDelayStyle(song.commandDelayStyle);
		state.setInstruments(lane.instruments);
		state.setTables(itemsForSong(project.tables, lane.songIndex));
		if (typeof state.setChipVariant === 'function') {
			state.setChipVariant(isYm ? 'YM' : 'AY');
		}
		if (typeof state.setAymFrequency === 'function') {
			state.setAymFrequency(chipFrequency);
		} else if (state.aymFrequency !== undefined) {
			state.aymFrequency = chipFrequency;
		}
		return state;
	}

	protected createPipeline(
		modules: PsgExportModules,
		state: AyCaptureState,
		lane: VgmLaneSetup
	): VgmLanePipeline<SongCaptureResult> {
		const { song, layout, samplesPerInterrupt } = lane;
		const audioDriver = new modules.AYAudioDriver(layout.totalChannelCount);
		const registerState = new modules.AYChipRegisterState(layout.totalChannelCount);
		const mixer = new modules.VirtualChannelMixer();
		if (layout.hasVirtual) {
			mixer.configure(
				layout.virtualChannelMap,
				TONE_CHANNELS,
				song.virtualChannelRoles ?? {}
			);
		}
		const frames: SongCaptureFrame[] = [];
		return {
			patternProcessor: new modules.TrackerPatternProcessor(state, audioDriver, {
				postMessage: () => {}
			}),
			registerState,
			result: {
				frames,
				orderIndices: [],
				rowStarts: [],
				songEnded: false,
				instruments: lane.instruments as CapturedAySampleInstrument[],
				chipFrequency: song.chipFrequency ?? AY_DEFAULT_CLOCK,
				interruptFrequency: lane.interruptFrequency,
				isYm: ayIsYmChip(song, AY_DEFAULT_CLOCK)
			},
			captureFrame: () => {
				const stateToConvert = mixer.hasVirtualChannels()
					? mixer.merge(registerState, state)
					: registerState;
				const sample = extractHardwareSampleStates(
					state,
					(channelIndex) => audioDriver.getEffectiveTone(state, channelIndex),
					(channelIndex) =>
						mixer.hasVirtualChannels()
							? mixer.getHardwareChannelIndex(channelIndex)
							: channelIndex
				);
				frames.push({
					registers: [...convertRegisterStateToAYRegisters(stateToConvert)],
					sid: extractHardwareSidStates(stateToConvert),
					syncbuzzer: extractHardwareSyncBuzzerStates(stateToConvert),
					fm: extractHardwareFmStates(stateToConvert),
					envFm: extractHardwareEnvFmStates(stateToConvert),
					sample,
					writeEnvelopeShape: Boolean(stateToConvert.forceEnvelopeShapeWrite)
				});
				registerState.forceEnvelopeShapeWrite = false;
				advanceAyDigiSamples(state, audioDriver, modules, samplesPerInterrupt);
			}
		};
	}

	override finishCapture(result: SongCaptureResult, summary: VgmCaptureSummary): void {
		super.finishCapture(result, summary);
		result.rowStarts = [...summary.rowStarts];
		result.songEnded = summary.songEnded;
	}

	createStream(captures: readonly SongCaptureResult[]): VgmChipStream {
		const appends = captures.map((_, index): AyRegisterAppend => {
			const chipIndex = toVgmChipIndex(index);
			return (commands, register, value) =>
				this.appendWrite(commands, register, value, chipIndex);
		});
		return new AyVgmStream(captures, appends);
	}

	protected appendWrite(
		commands: number[],
		register: number,
		value: number,
		chipIndex: VgmChipIndex
	): void {
		appendAyWrite(commands, register, value, chipIndex);
	}

	headerChip(
		captures: readonly SongCaptureResult[],
		songs: readonly Song[]
	): VgmHeaderChip | null {
		const firstSong = songs[0];
		return {
			clockOffset: VGM_HEADER_AY8910_CLOCK,
			clock: captures[0]?.chipFrequency ?? 0,
			dual: captures.length > 1,
			bytes: firstSong ? [[VGM_HEADER_AY8910_TYPE, resolveSongAyType(firstSong)]] : []
		};
	}
}

export const AY_VGM_CODEC = new AyVgmCodec();
