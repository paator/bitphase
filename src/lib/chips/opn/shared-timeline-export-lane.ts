import type { ResourceLoader } from '../base/resource-loader';
import {
	createYmfmExportLaneFactory,
	type YmfmExportChip,
	type YmfmExportEngine,
	type YmfmExportEngineOptions
} from '../ymfm/shared-timeline-export-lane';
import { OPN_AUDIO_SLOT_KIND } from './audio-slot-kind';
import {
	createOpnPlayer,
	loadOpnRuntimeModules,
	opnClockRate,
	type OpnRegisterState
} from './runtime';
import { OPN_CHIP_SCHEMA } from './schema';
import { opnSongOutputLevel } from './song-settings';

type OpnEngineModule = {
	OpnSoundEngine: new (
		wasm: WebAssembly.Exports,
		options: YmfmExportEngineOptions & { clockRate: number; outputLevel: number }
	) => YmfmExportEngine<OpnRegisterState>;
};

async function loadOpnExportChip(
	loader: ResourceLoader
): Promise<YmfmExportChip<OpnRegisterState>> {
	const [modules, { OpnSoundEngine }] = await Promise.all([
		loadOpnRuntimeModules((path) => loader.loadModule(path)),
		loader.loadModule<OpnEngineModule>('opn/opn-engine.js')
	]);
	return {
		createPlayer: (source) => createOpnPlayer(modules, source),
		createEngine: (wasm, song, options) =>
			new OpnSoundEngine(wasm, {
				...options,
				clockRate: opnClockRate(song),
				outputLevel: opnSongOutputLevel(song)
			})
	};
}

export const createOpnSharedTimelineExportLane = createYmfmExportLaneFactory({
	chipType: 'opn',
	chipName: 'YM2203 FM',
	audioSlotKind: OPN_AUDIO_SLOT_KIND,
	channelCount: () => OPN_CHIP_SCHEMA.channelLabels.length,
	loadChip: loadOpnExportChip
});
