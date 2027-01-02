import type { YmfmPlayer } from '../ymfm/player';
import {
	createYmfmPlayer,
	loadYmfmRuntimeModules,
	type ModuleLoad,
	type YmfmAudioDriver,
	type YmfmPlayerSource,
	type YmfmRegisterState,
	type YmfmRuntimeModules
} from '../ymfm/runtime';
import { isOpllDrumMode, OPLL_NTSC_CLOCK, opllHardwareChannelCount } from './schema';

export interface OpllRegisterState extends YmfmRegisterState<OpllRegisterState> {}

type OpllAudioDriver = YmfmAudioDriver & { setDrumMode(enabled: boolean): void };

export type OpllRuntimeModules = YmfmRuntimeModules<OpllRegisterState, OpllAudioDriver>;

export type OpllPlayer = YmfmPlayer<OpllRegisterState>;

const OPLL_MODULE_PATHS = {
	state: 'opll/opll-state.js',
	audioDriver: 'opll/opll-audio-driver.js',
	registerState: 'opll/opll-register-state.js',
	virtualChannelMixer: 'opll/opll-virtual-channel-mixer.js'
};

export function loadOpllRuntimeModules(load: ModuleLoad): Promise<OpllRuntimeModules> {
	return loadYmfmRuntimeModules(OPLL_MODULE_PATHS, load);
}

export function opllClockRate(song: { chipFrequency?: number }): number {
	return song.chipFrequency && song.chipFrequency > 0 ? song.chipFrequency : OPLL_NTSC_CLOCK;
}

export function createOpllPlayer(
	modules: OpllRuntimeModules,
	source: YmfmPlayerSource
): OpllPlayer {
	const { song } = source;
	return createYmfmPlayer(modules, source, {
		clockRate: opllClockRate(song),
		hardwareCount: opllHardwareChannelCount(song),
		configureDriver: (driver) => driver.setDrumMode(isOpllDrumMode(song))
	});
}
