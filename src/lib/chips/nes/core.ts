import { NESProcessor } from './processor';
import { NESConverter } from './adapter';
import { NESFormatter } from './formatter';
import { NESChipRenderer } from './renderer';
import { NES_CHIP_SCHEMA } from './schema';
import { NES_AUDIO_SLOT_KIND } from './audio-slot-kind';
import { NES_PLAYBACK_DEBUG } from './playback-debug';
import { NES_INSTRUMENT_SPEC } from './instrument-spec';
import { describeNesEffect, listNesEffectStatusHints, nesPianoEffectGesture } from './effects';
import { nesPatternColumnHelp } from './column-help';
import type { Chip } from '../types';

export const NES_CHIP: Chip = {
	type: 'nes',
	name: '2A03 / 2A07',
	newSong: { label: '2A03 / 2A07', examples: 'NES, Famicom' },
	wasmUrl: 'nes/nes_apu.wasm',
	audioSlotKind: NES_AUDIO_SLOT_KIND,
	processorMap: (chip) => new NESProcessor(chip),
	schema: NES_CHIP_SCHEMA,
	createConverter: () => new NESConverter(),
	createFormatter: () => new NESFormatter(),
	createRenderer: (loader, binding) => new NESChipRenderer(loader, binding),
	instrumentEditor: undefined,
	previewRow: undefined,
	playbackDebug: NES_PLAYBACK_DEBUG,
	instrument: NES_INSTRUMENT_SPEC,
	hints: {
		describeEffect: describeNesEffect,
		listEffectStatusHints: listNesEffectStatusHints,
		patternColumnHelp: nesPatternColumnHelp
	},
	pianoEffectGesture: nesPianoEffectGesture
};

export const CHIP = NES_CHIP;
