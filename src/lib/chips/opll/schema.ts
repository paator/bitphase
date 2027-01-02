import type { ChipSchema } from '../base/schema';
import { OPLL_NTSC_CLOCK } from '../../../../public/opll/opll-constants.js';
import {
	FM_A4_SETTING,
	FM_INTERRUPT_SETTING,
	FM_PATTERN_FIELDS,
	FM_PATTERN_TEMPLATE,
	FM_TUNING
} from '../ymfm/schema';
import { OPLL_EFFECT_HINTS } from './effects';

export { OPLL_NTSC_CLOCK };
export const OPLL_PAL_CLOCK = 3_546_893;
export const OPLL_DRUM_MODE_SETTING = 'drumMode';

const FM_LABELS = ['FM 1', 'FM 2', 'FM 3', 'FM 4', 'FM 5', 'FM 6', 'FM 7', 'FM 8', 'FM 9'];
const DRUM_LABELS = ['Bass drum', 'Snare', 'Tom', 'Cymbal', 'Hi-hat'];

export function isOpllDrumMode(song: object): boolean {
	return (song as Record<string, unknown>)[OPLL_DRUM_MODE_SETTING] === true;
}

export function opllHardwareChannelCount(song: object): number {
	return schemaForSettings(song as Record<string, unknown>).channelLabels.length;
}

function schemaForSettings(settings: Record<string, unknown>): ChipSchema {
	return isOpllDrumMode(settings) ? OPLL_DRUM_MODE_SCHEMA : OPLL_CHIP_SCHEMA;
}

export const OPLL_CHIP_SCHEMA: ChipSchema = {
	chipType: 'opll',
	...FM_TUNING,
	...OPLL_EFFECT_HINTS.stickyEffects,
	channelLabels: FM_LABELS,
	schemaForSettings,
	template: FM_PATTERN_TEMPLATE,
	fields: FM_PATTERN_FIELDS,
	settings: [
		{
			key: OPLL_DRUM_MODE_SETTING,
			label: 'Channels',
			type: 'toggle',
			options: [
				{ label: '9 FM', value: false },
				{ label: '6 FM + 5 drums', value: true }
			],
			defaultValue: false,
			group: 'chip'
		},
		{
			key: 'chipFrequency',
			label: 'Chip Frequency',
			type: 'select',
			options: [
				{ label: 'NTSC / MSX (3.5795 MHz)', value: OPLL_NTSC_CLOCK },
				{ label: 'PAL (3.5469 MHz)', value: OPLL_PAL_CLOCK }
			],
			defaultValue: OPLL_NTSC_CLOCK,
			group: 'chip',
			notifyAudioService: true
		},
		FM_INTERRUPT_SETTING,
		FM_A4_SETTING
	]
};

const OPLL_DRUM_MODE_SCHEMA: ChipSchema = {
	...OPLL_CHIP_SCHEMA,
	channelLabels: [...FM_LABELS.slice(0, 6), ...DRUM_LABELS]
};
