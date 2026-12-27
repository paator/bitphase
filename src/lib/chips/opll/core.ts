import { OPLLProcessor } from './processor';
import { OPLLConverter } from './adapter';
import { OPLLFormatter } from './formatter';
import { OPLLChipRenderer } from './renderer';
import { OPLL_CHIP_SCHEMA } from './schema';
import { OPLL_AUDIO_SLOT_KIND } from './audio-slot-kind';
import { OPLL_PLAYBACK_DEBUG } from './playback-debug';
import { OPLL_INSTRUMENT_SPEC } from './instrument-spec';
import { describeOpllEffect, listOpllEffectStatusHints } from './effects';
import { opllReleaseTailMs } from './release-tail';
import { opllPatternColumnHelp } from './column-help';
import type { Chip } from '../types';

export const OPLL_CHIP: Chip = {
	type: 'opll',
	name: 'YM2413 (MSX-MUSIC/FM-PAC, WIP)',
	shortName: 'YM2413',
	newSong: { label: 'YM2413 (MSX-MUSIC/FM-PAC, WIP)', examples: 'MSX' },
	wasmUrl: 'ymfm/ymfm.wasm',
	audioSlotKind: OPLL_AUDIO_SLOT_KIND,
	processorMap: (chip) => new OPLLProcessor(chip),
	schema: OPLL_CHIP_SCHEMA,
	createConverter: () => new OPLLConverter(),
	createFormatter: () => new OPLLFormatter(),
	createRenderer: (loader, binding) => new OPLLChipRenderer(loader, binding),
	releaseTailMs: opllReleaseTailMs,
	playbackDebug: OPLL_PLAYBACK_DEBUG,
	instrument: OPLL_INSTRUMENT_SPEC,
	hints: {
		describeEffect: describeOpllEffect,
		listEffectStatusHints: listOpllEffectStatusHints,
		patternColumnHelp: opllPatternColumnHelp
	}
};

export const CHIP = OPLL_CHIP;
