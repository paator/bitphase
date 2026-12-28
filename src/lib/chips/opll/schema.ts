import type { ChipSchema } from '../base/schema';
import type { OctaveRange } from '../../utils/note-utils';
import {
	OPLL_LOWEST_OCTAVE,
	OPLL_NTSC_CLOCK,
	OPLL_STEPS_PER_SEMITONE,
	OPLL_TUNING_A440
} from '../../../../public/opll/opll-constants.js';
import { opllStickyChannelEffectGroup } from './effects';

export { OPLL_NTSC_CLOCK };
export const OPLL_PAL_CLOCK = 3_546_893;
export const OPLL_DRUM_MODE_SETTING = 'drumMode';

const OCTAVE_RANGE: OctaveRange = { min: OPLL_LOWEST_OCTAVE, max: 8 };
const TUNING_TABLE_LENGTH = (OCTAVE_RANGE.max - OCTAVE_RANGE.min + 1) * 12;
const A4_NOTE_INDEX = (4 - OPLL_LOWEST_OCTAVE) * 12 + 9;
const FM_LABELS = ['FM 1', 'FM 2', 'FM 3', 'FM 4', 'FM 5', 'FM 6', 'FM 7', 'FM 8', 'FM 9'];
const DRUM_LABELS = ['Bass drum', 'Snare', 'Tom', 'Cymbal', 'Hi-hat'];

/** Values fall by the same step for every semitone, so slides and vibrato sound even over the range */
export function resolveOpllTuningTable(a4Hz: number): number[] {
	const shift = -12 * OPLL_STEPS_PER_SEMITONE * Math.log2(a4Hz / 440);
	return Array.from(
		{ length: TUNING_TABLE_LENGTH },
		(_, note) =>
			Math.round(
				(OPLL_TUNING_A440 + (A4_NOTE_INDEX - note) * OPLL_STEPS_PER_SEMITONE + shift) * 100
			) / 100
	);
}

export function opllSongTuningTable(song: { a4TuningHz?: unknown }): number[] {
	return resolveOpllTuningTable(Math.min(880, Math.max(220, Number(song.a4TuningHz ?? 440))));
}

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
	defaultTuningTable: resolveOpllTuningTable(440),
	stickyChannelEffectGroup: opllStickyChannelEffectGroup,
	channelLabels: FM_LABELS,
	schemaForSettings,
	template: '{note} {instrument}{table}{volume} {effect}',
	fields: {
		note: {
			key: 'note',
			type: 'note',
			length: 3,
			color: 'patternNote',
			selectable: 'atomic',
			usedForBacktracking: true,
			backtrackWhen: 'nonZero'
		},
		instrument: {
			key: 'instrument',
			type: 'symbol',
			length: 2,
			color: 'patternInstrument',
			selectable: 'character',
			allowZeroValue: false,
			usedForBacktracking: true,
			backtrackWhen: 'nonZero'
		},
		table: {
			key: 'table',
			type: 'symbol',
			length: 1,
			color: 'patternTable',
			selectable: 'character',
			usedForBacktracking: true,
			backtrackWhen: 'any'
		},
		volume: {
			key: 'volume',
			type: 'hex',
			length: 1,
			color: 'patternText',
			selectable: 'character',
			allowZeroValue: true,
			usedForBacktracking: true,
			backtrackWhen: 'nonZero',
			amplitude: true
		},
		effect: {
			key: 'effect',
			type: 'hex',
			length: 4,
			color: 'patternEffect',
			selectable: 'character'
		}
	},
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
		{
			key: 'interruptFrequency',
			label: 'Interrupt Frequency',
			type: 'select',
			options: [
				{ label: 'PAL (50 Hz)', value: 50 },
				{ label: 'NTSC (60 Hz)', value: 60 }
			],
			defaultValue: 50,
			min: 1,
			max: 1000,
			group: 'chip',
			notifyAudioService: true
		},
		{
			key: 'a4TuningHz',
			label: 'A4 (Hz)',
			type: 'number',
			min: 220,
			max: 880,
			defaultValue: 440,
			group: 'chip',
			notifyAudioService: true,
			startNewRow: true
		}
	],
	resolveTuningTable: opllSongTuningTable,
	tuningTableSettingKeys: ['a4TuningHz'],
	octaveRange: OCTAVE_RANGE
};

const OPLL_DRUM_MODE_SCHEMA: ChipSchema = {
	...OPLL_CHIP_SCHEMA,
	channelLabels: [...FM_LABELS.slice(0, 6), ...DRUM_LABELS]
};
