import type { ResourceLoader } from '../base/resource-loader';
import {
	createYmfmExportLaneFactory,
	type YmfmExportChip,
	type YmfmExportEngine,
	type YmfmExportEngineOptions
} from '../ymfm/shared-timeline-export-lane';
import { OPLL_AUDIO_SLOT_KIND } from './audio-slot-kind';
import {
	createOpllPlayer,
	loadOpllRuntimeModules,
	opllClockRate,
	type OpllRegisterState
} from './runtime';
import { isOpllDrumMode, opllHardwareChannelCount } from './schema';

type OpllExportEngine = YmfmExportEngine<OpllRegisterState> & {
	setDrumMode(enabled: boolean): void;
};

type OpllEngineModule = {
	OpllSoundEngine: new (
		wasm: WebAssembly.Exports,
		options: YmfmExportEngineOptions & { clockRate: number }
	) => OpllExportEngine;
};

async function loadOpllExportChip(
	loader: ResourceLoader
): Promise<YmfmExportChip<OpllRegisterState>> {
	const [modules, { OpllSoundEngine }] = await Promise.all([
		loadOpllRuntimeModules((path) => loader.loadModule(path)),
		loader.loadModule<OpllEngineModule>('opll/opll-engine.js')
	]);
	return {
		createPlayer: (source) => createOpllPlayer(modules, source),
		createEngine(wasm, song, options) {
			const engine = new OpllSoundEngine(wasm, {
				...options,
				clockRate: opllClockRate(song)
			});
			engine.setDrumMode(isOpllDrumMode(song));
			return engine;
		}
	};
}

export const createOpllSharedTimelineExportLane = createYmfmExportLaneFactory({
	chipType: 'opll',
	chipName: 'YM2413',
	audioSlotKind: OPLL_AUDIO_SLOT_KIND,
	channelCount: opllHardwareChannelCount,
	loadChip: loadOpllExportChip
});
