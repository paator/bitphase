import { OPNProcessor } from './processor';
import { OPNConverter } from './adapter';
import { OPNFormatter } from './formatter';
import { OPNChipRenderer } from './renderer';
import { OPN_CHIP_SCHEMA } from './schema';
import { OPN_AUDIO_SLOT_KIND } from './audio-slot-kind';
import { OPN_PLAYBACK_DEBUG } from './playback-debug';
import { OPN_INSTRUMENT_SPEC } from './instrument-spec';
import { OPN_EFFECT_HINTS } from './effects';
import { opnReleaseTailMs } from './release-tail';
import { opnPatternColumnHelp } from './column-help';
import type { Chip } from '../types';

export const OPN_CHIP: Chip = {
	type: 'opn',
	name: 'YM2203/OPN FM',
	shortName: 'YM2203 FM',
	wasmUrl: 'ymfm/ymfm.wasm',
	audioSlotKind: OPN_AUDIO_SLOT_KIND,
	processorMap: (chip) => new OPNProcessor(chip),
	schema: OPN_CHIP_SCHEMA,
	createConverter: () => new OPNConverter(),
	createFormatter: () => new OPNFormatter(),
	createRenderer: (loader, binding) => new OPNChipRenderer(loader, binding),
	releaseTailMs: opnReleaseTailMs,
	playbackDebug: OPN_PLAYBACK_DEBUG,
	instrument: OPN_INSTRUMENT_SPEC,
	hints: {
		...OPN_EFFECT_HINTS.editorHints,
		patternColumnHelp: opnPatternColumnHelp
	}
};

export const CHIP = OPN_CHIP;
