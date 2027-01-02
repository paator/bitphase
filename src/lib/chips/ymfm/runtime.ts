import type { Table } from '../../models/project';
import type { Instrument, Song } from '../../models/song';
import type { YmfmPatternProcessor, YmfmPlayer, YmfmPlayerState } from './player';
import { fmSongTuningTable } from './tuning';

export type YmfmRegisterState<State> = {
	channels: unknown[];
	resize(count: number): void;
	clone(): State;
};

export type YmfmAudioDriver = {
	setVirtualChannelMode(resolver: ((index: number) => number) | null): void;
};

type YmfmVirtualChannelMixer<State> = {
	configure(
		map: Record<number, number>,
		hardwareCount: number,
		roles?: Record<number, Record<number, string>>
	): void;
	getTotalVirtualChannelCount(): number;
	hasVirtualChannels(): boolean;
	getHardwareChannelIndex(index: number): number;
	resolve(registerState: State, state: YmfmPlayerState): State;
};

export type YmfmRuntimeModules<State, Driver extends YmfmAudioDriver = YmfmAudioDriver> = {
	State: new (sharedTimeline?: unknown) => YmfmPlayerState;
	AudioDriver: new () => Driver;
	RegisterState: new (channelCount?: number) => State;
	VirtualChannelMixer: new () => YmfmVirtualChannelMixer<State>;
	TrackerPatternProcessor: new (
		state: YmfmPlayerState,
		driver: Driver,
		port: { postMessage(): void }
	) => YmfmPatternProcessor<State>;
};

export type YmfmModulePaths = {
	state: string;
	audioDriver: string;
	registerState: string;
	virtualChannelMixer: string;
};

export type ModuleLoad = <T>(path: string) => Promise<T>;

export async function loadYmfmRuntimeModules<State, Driver extends YmfmAudioDriver>(
	paths: YmfmModulePaths,
	load: ModuleLoad
): Promise<YmfmRuntimeModules<State, Driver>> {
	type Modules = YmfmRuntimeModules<State, Driver>;
	const loadDefault = async <Key extends keyof Modules>(path: string): Promise<Modules[Key]> =>
		(await load<{ default: Modules[Key] }>(path)).default;
	const [StateClass, AudioDriver, RegisterState, VirtualChannelMixer, TrackerPatternProcessor] =
		await Promise.all([
			loadDefault<'State'>(paths.state),
			loadDefault<'AudioDriver'>(paths.audioDriver),
			loadDefault<'RegisterState'>(paths.registerState),
			loadDefault<'VirtualChannelMixer'>(paths.virtualChannelMixer),
			loadDefault<'TrackerPatternProcessor'>('tracker/tracker-pattern-processor.js')
		]);
	return {
		State: StateClass,
		AudioDriver,
		RegisterState,
		VirtualChannelMixer,
		TrackerPatternProcessor
	};
}

export type YmfmPlayerSource = {
	song: Song;
	instruments: Instrument[];
	tables: Table[];
	sharedTimeline: unknown;
};

export function createYmfmPlayer<
	State extends YmfmRegisterState<State>,
	Driver extends YmfmAudioDriver
>(
	modules: YmfmRuntimeModules<State, Driver>,
	{ song, instruments, tables, sharedTimeline }: YmfmPlayerSource,
	chip: { clockRate: number; hardwareCount: number; configureDriver?: (driver: Driver) => void }
): YmfmPlayer<State> {
	const { hardwareCount } = chip;
	const mixer = new modules.VirtualChannelMixer();
	mixer.configure(song.virtualChannelMap, hardwareCount, song.virtualChannelRoles);
	const channelCount = mixer.getTotalVirtualChannelCount();

	const state = sharedTimeline ? new modules.State(sharedTimeline) : new modules.State();
	state.resizeChannels(channelCount);
	state.setClockRate(chip.clockRate);
	state.setTuningTable(song.tuningTable?.length ? song.tuningTable : fmSongTuningTable(song));
	state.setCommandDelayStyle(song.commandDelayStyle);
	state.setInstruments(instruments);
	state.setTables(tables);

	const driver = new modules.AudioDriver();
	chip.configureDriver?.(driver);
	if (mixer.hasVirtualChannels()) {
		driver.setVirtualChannelMode((index) => mixer.getHardwareChannelIndex(index));
	}
	const registerState = new modules.RegisterState(channelCount);
	return {
		state,
		registerState,
		patternProcessor: new modules.TrackerPatternProcessor(state, driver, {
			postMessage: () => {}
		}),
		hardwareState: () => mixer.resolve(registerState, state)
	};
}
