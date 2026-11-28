import { SAAProcessor } from './processor';
import { SAAConverter } from './adapter';
import { SAAFormatter } from './formatter';
import { SAAChipRenderer } from './renderer';
import { SAA_CHIP_SCHEMA } from './schema';
import { SAA_AUDIO_SLOT_KIND } from './audio-slot-kind';
import { describeSaaEffect, listSaaEffectStatusHints } from './effects';
import { SAA_PLAYBACK_DEBUG } from './playback-debug';
import { SAA_PATTERN_COLUMN_HOVER_FIELDS, saaPatternColumnTooltip } from './column-tooltip';
import type { Chip } from '../types';

export const SAA_CHIP: Chip = {
	type: 'saa',
	name: 'SAA1099',
	wasmUrl: 'saa/saasound.wasm',
	audioSlotKind: SAA_AUDIO_SLOT_KIND,
	processorMap: (chip) => new SAAProcessor(chip),
	schema: SAA_CHIP_SCHEMA,
	createConverter: () => new SAAConverter(),
	createFormatter: () => new SAAFormatter(),
	createRenderer: (loader, binding) => new SAAChipRenderer(loader, binding),
	playbackDebug: SAA_PLAYBACK_DEBUG,
	describeEffect: describeSaaEffect,
	listEffectStatusHints: listSaaEffectStatusHints,
	patternColumnHoverFields: SAA_PATTERN_COLUMN_HOVER_FIELDS,
	patternColumnTooltip: saaPatternColumnTooltip
};

export const CHIP = SAA_CHIP;
