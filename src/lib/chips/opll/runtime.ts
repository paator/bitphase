import type { CommandDelayStyle } from '../../models/command-delay-style';
import type { Instrument, Pattern, Song } from '../../models/song';
import type { Table } from '../../models/project';
import { normalizeVirtualChannelMap } from '../../models/virtual-channels';
import type { OfflineSharedTimeline } from '../base/offline-shared-timeline-render';
import {
	isOpllDrumMode,
	OPLL_NTSC_CLOCK,
	opllHardwareChannelCount,
	opllSongTuningTable
} from './schema';

export type OpllRegisterState = {
	channels: unknown[];
	resize(count: number): void;
	clone(): OpllRegisterState;
};

export type OpllState = {
	currentPattern: Pattern | null;
	setPattern(pattern: Pattern): void;
	timeline: OfflineSharedTimeline;
	setClockRate(clockRate: number): void;
	setTuningTable(table: number[]): void;
	setCommandDelayStyle(style: CommandDelayStyle): void;
	setInstruments(instruments: unknown[]): void;
	setTables(tables: unknown[]): void;
	setIntFrequency(frequency: number, sampleRate: number): void;
	setPatternOrder(order: number[], loopPointId: number): void;
	setSpeed(speed: number): void;
	setTempo(tempo: number): void;
	updateSamplesPerTick(sampleRate: number): void;
	resizeChannels(count: number): void;
};

type OpllAudioDriver = {
	setDrumMode(enabled: boolean): void;
	setVirtualChannelMode(resolver: ((index: number) => number) | null): void;
};

type OpllVirtualChannelMixer = {
	configure(
		map: Record<number, number>,
		hardwareCount: number,
		roles?: Record<number, Record<number, string>>
	): void;
	getTotalVirtualChannelCount(): number;
	hasVirtualChannels(): boolean;
	getHardwareChannelIndex(index: number): number;
	resolve(registerState: OpllRegisterState, state: OpllState): OpllRegisterState;
};

type OpllPatternProcessor = {
	parsePatternRow(pattern: Pattern, row: number, registerState: OpllRegisterState): void;
	processSpeedTable(): void;
	processTrackerTick(registerState: OpllRegisterState): void;
};

export type OpllRuntimeModules = {
	OpllState: new (sharedTimeline?: unknown) => OpllState;
	OpllAudioDriver: new () => OpllAudioDriver;
	OpllRegisterState: new (channelCount?: number) => OpllRegisterState;
	OpllVirtualChannelMixer: new () => OpllVirtualChannelMixer;
	TrackerPatternProcessor: new (
		state: OpllState,
		driver: OpllAudioDriver,
		port: { postMessage(): void }
	) => OpllPatternProcessor;
};

export type OpllPlayer = {
	state: OpllState;
	patternProcessor: OpllPatternProcessor;
	registerState: OpllRegisterState;
	/** What the chip's own channels play, after virtual channels are merged */
	hardwareState(): OpllRegisterState;
};

export async function loadOpllRuntimeModules(
	load: <T>(path: string) => Promise<T>
): Promise<OpllRuntimeModules> {
	const [state, driver, registers, mixer, processor] = await Promise.all([
		load<{ default: OpllRuntimeModules['OpllState'] }>('opll/opll-state.js'),
		load<{ default: OpllRuntimeModules['OpllAudioDriver'] }>('opll/opll-audio-driver.js'),
		load<{ default: OpllRuntimeModules['OpllRegisterState'] }>('opll/opll-register-state.js'),
		load<{ default: OpllRuntimeModules['OpllVirtualChannelMixer'] }>(
			'opll/opll-virtual-channel-mixer.js'
		),
		load<{ default: OpllRuntimeModules['TrackerPatternProcessor'] }>(
			'tracker/tracker-pattern-processor.js'
		)
	]);
	return {
		OpllState: state.default,
		OpllAudioDriver: driver.default,
		OpllRegisterState: registers.default,
		OpllVirtualChannelMixer: mixer.default,
		TrackerPatternProcessor: processor.default
	};
}

export function opllClockRate(song: { chipFrequency?: number }): number {
	return song.chipFrequency && song.chipFrequency > 0 ? song.chipFrequency : OPLL_NTSC_CLOCK;
}

/** Sets up the same classes that playback uses, for exports that run outside the audio worklet */
export function createOpllPlayer(
	modules: OpllRuntimeModules,
	song: Song,
	instruments: Instrument[],
	tables: Table[],
	sharedTimeline: unknown
): OpllPlayer {
	const hardwareCount = opllHardwareChannelCount(song);
	const mixer = new modules.OpllVirtualChannelMixer();
	mixer.configure(
		normalizeVirtualChannelMap(song.virtualChannelMap, hardwareCount),
		hardwareCount,
		song.virtualChannelRoles ?? {}
	);
	const channelCount = mixer.getTotalVirtualChannelCount();

	const state = sharedTimeline ? new modules.OpllState(sharedTimeline) : new modules.OpllState();
	state.resizeChannels(channelCount);
	state.setClockRate(opllClockRate(song));
	state.setTuningTable(song.tuningTable?.length ? song.tuningTable : opllSongTuningTable(song));
	state.setCommandDelayStyle(song.commandDelayStyle);
	state.setInstruments(instruments);
	state.setTables(tables);

	const driver = new modules.OpllAudioDriver();
	driver.setDrumMode(isOpllDrumMode(song));
	if (mixer.hasVirtualChannels()) {
		driver.setVirtualChannelMode((index) => mixer.getHardwareChannelIndex(index));
	}
	const registerState = new modules.OpllRegisterState(channelCount);
	return {
		state,
		registerState,
		patternProcessor: new modules.TrackerPatternProcessor(state, driver, {
			postMessage: () => {}
		}),
		hardwareState: () => mixer.resolve(registerState, state)
	};
}
