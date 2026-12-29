import { AYProcessor } from './processor';
import { AYConverter } from './adapter';
import { AYFormatter } from './formatter';
import { AYChipRenderer } from './renderer';
import { AY_CHIP_SCHEMA } from './schema';
import { AYUMI_AUDIO_SLOT_KIND } from './audio-slot-kind';
import { AY_PLAYBACK_DEBUG } from './playback-debug';
import { AY_INSTRUMENT_SPEC } from './instrument-spec';
import { describeAyEffect, listAyEffectStatusHints } from './effects';
import { transposeAyAdditionalPitch } from './transpose';
import { ayPatternColumnTooltip, describeAyEnvelopePeriod } from './envelope';
import { ayPatternColumnHelp } from './column-help';
import { AY_AUTO_ENVELOPE } from './auto-envelope';
import type { Chip } from '../types';

export const AY_CHIP: Chip = {
	type: 'ay',
	name: 'AY-3-8910 / YM2149F',
	newSong: { label: 'AY/YM', examples: 'ZX Spectrum, Amstrad CPC, Atari ST…' },
	wasmUrl: 'ay/ayumi.wasm',
	audioSlotKind: AYUMI_AUDIO_SLOT_KIND,
	processorMap: (chip) => new AYProcessor(chip),
	schema: AY_CHIP_SCHEMA,
	createConverter: () => new AYConverter(),
	createFormatter: () => new AYFormatter(),
	createRenderer: (loader, binding) => new AYChipRenderer(loader, binding),
	playbackDebug: AY_PLAYBACK_DEBUG,
	instrument: AY_INSTRUMENT_SPEC,
	hints: {
		describeEffect: describeAyEffect,
		listEffectStatusHints: listAyEffectStatusHints,
		patternColumnTooltip: ayPatternColumnTooltip,
		describePatternRowField: describeAyEnvelopePeriod,
		patternColumnHelp: ayPatternColumnHelp
	},
	transposeAdditionalPitch: transposeAyAdditionalPitch,
	autoEnvelope: AY_AUTO_ENVELOPE
};

export const CHIP = AY_CHIP;
