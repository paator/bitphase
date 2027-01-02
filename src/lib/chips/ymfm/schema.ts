import { TV_INTERRUPT_OPTIONS } from '../base/interrupt-options';
import type { ChipField, ChipSetting } from '../base/schema';
import { FM_OCTAVE_RANGE, fmSongTuningTable, resolveFmTuningTable } from './tuning';

export const FM_PATTERN_TEMPLATE = '{note} {instrument}{table}{volume} {effect}';

export const FM_PATTERN_FIELDS: Record<string, ChipField> = {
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
};

export const FM_INTERRUPT_SETTING: ChipSetting = {
	key: 'interruptFrequency',
	label: 'Interrupt Frequency',
	type: 'select',
	options: TV_INTERRUPT_OPTIONS,
	defaultValue: 50,
	min: 1,
	max: 1000,
	group: 'chip',
	notifyAudioService: true
};

export const FM_A4_SETTING: ChipSetting = {
	key: 'a4TuningHz',
	label: 'A4 (Hz)',
	type: 'number',
	min: 220,
	max: 880,
	defaultValue: 440,
	group: 'chip',
	notifyAudioService: true,
	startNewRow: true
};

export const FM_TUNING = {
	defaultTuningTable: resolveFmTuningTable(440),
	resolveTuningTable: fmSongTuningTable,
	tuningTableSettingKeys: ['a4TuningHz'],
	octaveRange: FM_OCTAVE_RANGE
};
