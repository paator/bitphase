import { SAAProcessor } from './processor';
import { SAAConverter } from './adapter';
import { SAAFormatter } from './formatter';
import { SAAChipRenderer } from './renderer';
import { SAA_CHIP_SCHEMA } from './schema';
import { SAA_AUDIO_SLOT_KIND } from './audio-slot-kind';
import { describeSaaEffect, listSaaEffectStatusHints } from './effects';
import { SAA_PLAYBACK_DEBUG } from './playback-debug';
import { saaPatternColumnTooltip } from './column-tooltip';
import { SAA_INSTRUMENT_SPEC } from './instrument-spec';
import { SAA_HEADER_ROUTES } from './header-routes';
import { describeSaaPatternRowField } from './pattern-row-hints';
import { saaPatternColumnHelp } from './column-help';
import type { Chip } from '../types';

export const SAA_CHIP: Chip = {
	type: 'saa',
	name: 'SAA1099',
	newSong: { label: 'SAA1099 (WIP)', examples: 'SAM Coupé, Creative Music System' },
	wasmUrl: 'saa/saasound.wasm',
	audioSlotKind: SAA_AUDIO_SLOT_KIND,
	processorMap: (chip) => new SAAProcessor(chip),
	schema: SAA_CHIP_SCHEMA,
	createConverter: () => new SAAConverter(),
	createFormatter: () => new SAAFormatter(),
	createRenderer: (loader, binding) => new SAAChipRenderer(loader, binding),
	playbackDebug: SAA_PLAYBACK_DEBUG,
	instrument: SAA_INSTRUMENT_SPEC,
	hints: {
		describeEffect: describeSaaEffect,
		listEffectStatusHints: listSaaEffectStatusHints,
		patternColumnTooltip: saaPatternColumnTooltip,
		patternColumnHelp: saaPatternColumnHelp,
		describePatternRowField: describeSaaPatternRowField
	},
	headerRoutes: SAA_HEADER_ROUTES
};

export const CHIP = SAA_CHIP;
