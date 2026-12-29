import type { ChipSchema } from '../base/schema';
import { PT3TuneTables, generate12TETTuningTable } from '../../models/pt3/tuning-tables';
import {
	readAyEnvelopeSticky,
	readPt3EnvelopeSticky,
	resolvePt3Instrument
} from './playback-carry';
import { resolvePt3Table } from './pt3-tables';
import { ayStickyChannelEffectGroup } from './effects';
import { PT3_MODE_SETTING } from './song-settings';

export const ATARI_ST_CHIP_FREQUENCY = 2_000_000;
const LEGACY_ST_CHIP_VARIANT = 'ST';
export const SUNSOFT_5B_CHIP_FREQUENCY = 894_886;

export const AY_CHIP_SCHEMA: ChipSchema = {
	chipType: 'ay',
	excludedEffectCommands: ['3', '9', 'B'],
	defaultTuningTable: PT3TuneTables[2],
	defaultChipVariant: 'AY',
	readGlobalStickyRow: readAyEnvelopeSticky,
	stickyChannelEffectGroup: ayStickyChannelEffectGroup,
	globalTemplate: '{envelopeValue} {envelopeEffect} {noiseValue}',
	globalFields: {
		envelopeValue: {
			key: 'envelopeValue',
			type: 'hex',
			length: 4,
			color: 'patternEnvelope',
			allowZeroValue: true,
			usedForBacktracking: true,
			backtrackWhen: 'nonZero',
			previewOnEdit: true,
			noteEquivalent: true
		},
		envelopeEffect: {
			key: 'envelopeEffect',
			type: 'hex',
			length: 4,
			color: 'patternEffect',
			previewOnEdit: true,
			storesEffect: true
		},
		noiseValue: {
			key: 'noiseValue',
			type: 'hex',
			length: 2,
			color: 'patternNoise',
			allowZeroValue: true,
			usedForBacktracking: true,
			backtrackWhen: 'any',
			previewOnEdit: true
		}
	},
	channelLabels: ['A', 'B', 'C'],
	virtualChannelRoles: [{ id: 'timer', label: 'Timer notes', headerMark: 'Timer' }],
	globalColumnLabels: {
		envelopeValue: 'Env',
		envelopeEffect: 'Efx',
		noiseValue: 'NO'
	},
	template: '{note} {instrument}{envelopeShape}{table}{volume} {effect}',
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
		envelopeShape: {
			key: 'envelopeShape',
			type: 'hex',
			length: 1,
			color: 'patternEnvelope',
			selectable: 'character',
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
			key: 'chipVariant',
			label: 'Chip Type',
			type: 'toggle',
			options: [
				{ label: 'AY', value: 'AY' },
				{ label: 'YM', value: 'YM' }
			],
			defaultValue: 'AY',
			group: 'chip',
			notifyAudioService: true,
			disabledWhen: { key: 'stMixing', value: true },
			resolveDisplayValue: (value, context) => (context.stMixing === true ? 'YM' : value)
		},
		{
			key: 'chipFrequency',
			label: 'Chip Frequency',
			type: 'select',
			options: [
				{ label: 'Sinclair QL (0.75 MHz)', value: 750000 },
				{ label: 'Sunsoft 5B (0.8949 MHz)', value: SUNSOFT_5B_CHIP_FREQUENCY },
				{ label: 'Amstrad CPC (1 MHz)', value: 1000000 },
				{ label: 'ZX Spectrum (1.7734 MHz)', value: 1773400 },
				{ label: 'Pentagon (1.75 MHz)', value: 1750000 },
				{ label: 'MSX (1.7897 MHz)', value: 1789700 },
				{ label: 'Atari ST (2 MHz)', value: ATARI_ST_CHIP_FREQUENCY }
			],
			defaultValue: 1773400,
			group: 'chip',
			notifyAudioService: true,
			disabledWhen: { key: 'stMixing', value: true },
			resolveDisplayValue: (value, context) =>
				context.stMixing === true ? ATARI_ST_CHIP_FREQUENCY : value
		},
		{
			key: 'interruptFrequency',
			label: 'Interrupt Frequency',
			type: 'select',
			options: [
				{ label: 'Pentagon (48.828 Hz)', value: 48.828 },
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
			key: 'stereoLayout',
			label: 'Stereo',
			type: 'toggle',
			options: [
				{ label: 'ABC', value: 'ABC' },
				{ label: 'ACB', value: 'ACB' },
				{ label: 'CAB', value: 'CAB' },
				{ label: 'Mono', value: 'mono' }
			],
			defaultValue: 'ABC',
			group: 'chip',
			notifyAudioService: true,
			disabledWhen: { key: 'stMixing', value: true },
			resolveDisplayValue: (value, context) => (context.stMixing === true ? 'mono' : value)
		},
		{
			key: 'tuningTableIndex',
			label: 'Tuning table',
			type: 'select',
			options: [
				{ label: 'ProTracker 3.3', value: 0 },
				{ label: 'Sound Tracker', value: 1 },
				{ label: 'ASM or PSC (1.75 MHz)', value: 2 },
				{ label: 'RealSound', value: 3 },
				{ label: 'Natural', value: 4 }
			],
			dynamicOption: {
				value: 5,
				label: (ctx) => {
					const freq = Number(ctx.chipFrequency ?? 1773400);
					const mhz = (freq / 1_000_000).toFixed(2);
					return `Custom (${mhz} MHz)`;
				},
				showWhen: { key: PT3_MODE_SETTING, value: false }
			},
			defaultValue: 2,
			group: 'chip',
			notifyAudioService: true,
			startNewRow: true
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
			showWhen: { key: 'tuningTableIndex', value: 5 }
		},
		{
			key: PT3_MODE_SETTING,
			label: 'PT3 compatibility mode',
			type: 'toggle',
			options: [
				{ label: 'Off', value: false },
				{ label: 'On', value: true }
			],
			defaultValue: false,
			group: 'chip',
			notifyAudioService: true,
			startNewRow: true
		},
		{
			key: 'envelopePitchDithering',
			showWhen: { key: PT3_MODE_SETTING, value: false },
			label: 'Envelope pitch dithering',
			type: 'toggle',
			options: [
				{ label: 'Off', value: false },
				{ label: 'On', value: true }
			],
			defaultValue: false,
			group: 'chip',
			notifyAudioService: true
		},
		{
			key: 'stMixing',
			showWhen: { key: PT3_MODE_SETTING, value: false },
			label: 'ST mixing',
			type: 'toggle',
			options: [
				{ label: 'Off', value: false },
				{ label: 'On', value: true }
			],
			defaultValue: false,
			group: 'chip',
			notifyAudioService: true
		}
	],
	resolveTuningTable(song) {
		const index = Number(song.tuningTableIndex ?? 2);
		const chipFreq = Number(song.chipFrequency ?? 1773400);
		const a4 = Math.min(880, Math.max(220, Number(song.a4TuningHz ?? 440)));
		return resolveAYTuningTable(index, chipFreq, a4);
	},
	tuningTableSettingKeys: ['tuningTableIndex', 'a4TuningHz', 'chipFrequency'],
	applySettingSideEffects(key, value) {
		if (key === 'stMixing' && value === true) {
			return [
				{ key: 'chipVariant', value: 'YM' },
				{ key: 'stereoLayout', value: 'mono' },
				{ key: 'chipFrequency', value: ATARI_ST_CHIP_FREQUENCY }
			];
		}
		return [];
	},
	normalizeSettings(record) {
		if (record.stMixing === true || record.chipVariant === LEGACY_ST_CHIP_VARIANT) {
			return {
				...record,
				stMixing: true,
				chipVariant: 'YM',
				stereoLayout: 'mono',
				chipFrequency: ATARI_ST_CHIP_FREQUENCY
			};
		}
		return record;
	}
};

export const AY_PT3_PATTERN_SCHEMA: ChipSchema = {
	...AY_CHIP_SCHEMA,
	excludedEffectCommands: ['P', 'S'],
	singleEffectColumn: true,
	fields: {
		...AY_CHIP_SCHEMA.fields,
		instrument: { ...AY_CHIP_SCHEMA.fields.instrument, length: 1 },
		table: { ...AY_CHIP_SCHEMA.fields.table, label: 'Ornament', allowZeroValue: false }
	},
	globalTemplate: '{envelopeValue} {noiseValue}',
	globalFields: {
		envelopeValue: {
			...AY_CHIP_SCHEMA.globalFields!.envelopeValue,
			allowZeroValue: false
		},
		noiseValue: {
			...AY_CHIP_SCHEMA.globalFields!.noiseValue,
			allowZeroValue: false,
			usedForBacktracking: false
		}
	},
	globalColumnLabels: { envelopeValue: 'Env', noiseValue: 'NO' },
	readGlobalStickyRow: readPt3EnvelopeSticky,
	resolveChannelRow: (row) => resolvePt3Instrument(resolvePt3Table(row))
};

export function resolveAYTuningTable(
	index: number,
	chipFrequencyHz: number,
	a4TuningHz: number
): number[] {
	if (index >= 0 && index < PT3TuneTables.length) {
		return [...PT3TuneTables[index]];
	}
	if (index === 5) {
		return generate12TETTuningTable(chipFrequencyHz, a4TuningHz);
	}
	return [...PT3TuneTables[2]];
}
