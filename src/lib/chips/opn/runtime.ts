import type { YmfmPlayer } from '../ymfm/player';
import {
	createYmfmPlayer,
	loadYmfmRuntimeModules,
	type ModuleLoad,
	type YmfmPlayerSource,
	type YmfmRegisterState,
	type YmfmRuntimeModules
} from '../ymfm/runtime';
import { OPN_CHIP_SCHEMA, OPN_DEFAULT_CLOCK } from './schema';

export interface OpnRegisterState extends YmfmRegisterState<OpnRegisterState> {}

export type OpnRuntimeModules = YmfmRuntimeModules<OpnRegisterState>;

export type OpnPlayer = YmfmPlayer<OpnRegisterState>;

const OPN_MODULE_PATHS = {
	state: 'opn/opn-state.js',
	audioDriver: 'opn/opn-audio-driver.js',
	registerState: 'opn/opn-register-state.js',
	virtualChannelMixer: 'opn/opn-virtual-channel-mixer.js'
};

export function loadOpnRuntimeModules(load: ModuleLoad): Promise<OpnRuntimeModules> {
	return loadYmfmRuntimeModules(OPN_MODULE_PATHS, load);
}

export function opnClockRate(song: { chipFrequency?: number }): number {
	return song.chipFrequency && song.chipFrequency > 0 ? song.chipFrequency : OPN_DEFAULT_CLOCK;
}

export function createOpnPlayer(modules: OpnRuntimeModules, source: YmfmPlayerSource): OpnPlayer {
	return createYmfmPlayer(modules, source, {
		clockRate: opnClockRate(source.song),
		hardwareCount: OPN_CHIP_SCHEMA.channelLabels.length
	});
}
