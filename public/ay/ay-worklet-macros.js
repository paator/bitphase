import { resolveSidSyncbuzzerExclusive } from './ay-timer-row.js';
import {
	AY_FM_OFFSET_PERIOD,
	AY_FM_OFFSET_SEMITONE,
	DEFAULT_AY_FM_WAVEFORM,
	DEFAULT_AY_TIMER_WAVEFORM,
	decodeTimerWaveformPayload
} from './ay-timer-waveform.js';
import {
	INSTRUMENT_MACRO_NO_RELEASE,
	resolveStoredMacros,
	sampleStoredMacroRow
} from '../tracker/tracker-instrument-macros.js';

const AMPLITUDE_SLIDE_OFF = 0;
const AMPLITUDE_SLIDE_UP = 1;
const AMPLITUDE_SLIDE_DOWN = -1;

/**
 * @param {unknown} value
 */
function normalizeAmplitudeSlide(value) {
	if (value === AMPLITUDE_SLIDE_UP || value === AMPLITUDE_SLIDE_DOWN) return value;
	return AMPLITUDE_SLIDE_OFF;
}

/**
 * @param {boolean | number | string} value
 * @param {Record<string, unknown>} row
 */
function writeAmplitudeSlide(value, row) {
	row.amplitudeSliding = value !== AMPLITUDE_SLIDE_OFF;
	row.amplitudeSlideUp = value === AMPLITUDE_SLIDE_UP;
}

/** @type {import('../tracker/tracker-instrument-macros.js').WorkletMacroField[]} */
const AY_MIXER_FIELDS = [
	{ id: 'volume', kind: 'integer', min: 0, max: 15, defaultValue: 15 },
	{ id: 'tone', kind: 'boolean', defaultValue: true },
	{ id: 'noise', kind: 'boolean', defaultValue: false },
	{ id: 'envelope', kind: 'boolean', defaultValue: false },
	{ id: 'envelopeShape', kind: 'integer', min: 0, max: 15, defaultValue: 0 },
	{ id: 'retriggerEnvelope', kind: 'boolean', defaultValue: false },
	{ id: 'toneAdd', kind: 'integer', min: -4096, max: 4095, defaultValue: 0 },
	{ id: 'toneAccumulation', kind: 'boolean', defaultValue: false },
	{ id: 'noiseAdd', kind: 'integer', min: -31, max: 31, defaultValue: 0 },
	{ id: 'noiseAccumulation', kind: 'boolean', defaultValue: false },
	{ id: 'envelopeAdd', kind: 'integer', min: -255, max: 255, defaultValue: 0 },
	{ id: 'envelopeAccumulation', kind: 'boolean', defaultValue: false },
	{
		id: 'amplitudeSlide',
		kind: 'enum',
		min: AMPLITUDE_SLIDE_DOWN,
		max: AMPLITUDE_SLIDE_UP,
		defaultValue: AMPLITUDE_SLIDE_OFF,
		normalizeValue: normalizeAmplitudeSlide,
		toRow: writeAmplitudeSlide
	}
];

/**
 * @param {unknown} value
 * @param {Record<string, unknown>} row
 * @param {'fmWaveform' | 'envFmWaveform' | 'timerWaveform'} stepsKey
 * @param {'fmWaveformLoop' | 'envFmWaveformLoop' | 'timerWaveformLoop'} loopKey
 * @param {readonly number[]} fallback
 */
function writeWaveform(value, row, stepsKey, loopKey, fallback) {
	const payload = decodeTimerWaveformPayload(String(value), fallback);
	row[stepsKey] = payload.steps;
	row[loopKey] = payload.loop;
}

/** @type {import('../tracker/tracker-instrument-macros.js').WorkletMacroField[]} */
const AY_TIMER_FIELDS = [
	{
		id: 'sid',
		kind: 'boolean',
		defaultValue: false,
		toRow: (
			/** @type {boolean | number | string} */ value,
			/** @type {Record<string, unknown>} */ row
		) => {
			row.sid = Boolean(value);
		}
	},
	{
		id: 'syncbuzzer',
		kind: 'boolean',
		defaultValue: false,
		toRow: (
			/** @type {boolean | number | string} */ value,
			/** @type {Record<string, unknown>} */ row
		) => {
			row.syncbuzzer = Boolean(value);
		}
	},
	{
		id: 'fm',
		kind: 'boolean',
		defaultValue: false,
		toRow: (
			/** @type {boolean | number | string} */ value,
			/** @type {Record<string, unknown>} */ row
		) => {
			row.fm = Boolean(value);
		}
	},
	{
		id: 'fmOffsetMode',
		kind: 'enum',
		min: AY_FM_OFFSET_SEMITONE,
		max: AY_FM_OFFSET_PERIOD,
		defaultValue: AY_FM_OFFSET_SEMITONE,
		toRow: (
			/** @type {boolean | number | string} */ value,
			/** @type {Record<string, unknown>} */ row
		) => {
			row.fmOffsetMode = Number(value) === AY_FM_OFFSET_PERIOD ? 'period' : 'semitone';
		}
	},
	{
		id: 'fmWaveform',
		kind: 'waveform',
		defaultValue: JSON.stringify(DEFAULT_AY_FM_WAVEFORM),
		toRow: (
			/** @type {boolean | number | string} */ value,
			/** @type {Record<string, unknown>} */ row
		) => {
			writeWaveform(value, row, 'fmWaveform', 'fmWaveformLoop', DEFAULT_AY_FM_WAVEFORM);
		}
	},
	{
		id: 'envFm',
		kind: 'boolean',
		defaultValue: false,
		toRow: (
			/** @type {boolean | number | string} */ value,
			/** @type {Record<string, unknown>} */ row
		) => {
			row.envFm = Boolean(value);
		}
	},
	{
		id: 'envFmOffsetMode',
		kind: 'enum',
		min: AY_FM_OFFSET_SEMITONE,
		max: AY_FM_OFFSET_PERIOD,
		defaultValue: AY_FM_OFFSET_SEMITONE,
		toRow: (
			/** @type {boolean | number | string} */ value,
			/** @type {Record<string, unknown>} */ row
		) => {
			row.envFmOffsetMode = Number(value) === AY_FM_OFFSET_PERIOD ? 'period' : 'semitone';
		}
	},
	{
		id: 'envFmWaveform',
		kind: 'waveform',
		defaultValue: JSON.stringify(DEFAULT_AY_FM_WAVEFORM),
		toRow: (
			/** @type {boolean | number | string} */ value,
			/** @type {Record<string, unknown>} */ row
		) => {
			writeWaveform(value, row, 'envFmWaveform', 'envFmWaveformLoop', DEFAULT_AY_FM_WAVEFORM);
		}
	},
	{
		id: 'timerWaveform',
		kind: 'waveform',
		defaultValue: JSON.stringify(DEFAULT_AY_TIMER_WAVEFORM),
		toRow: (
			/** @type {boolean | number | string} */ value,
			/** @type {Record<string, unknown>} */ row
		) => {
			writeWaveform(
				value,
				row,
				'timerWaveform',
				'timerWaveformLoop',
				DEFAULT_AY_TIMER_WAVEFORM
			);
		}
	},
	{
		id: 'semitone',
		kind: 'integer',
		min: -127,
		max: 128,
		defaultValue: 0,
		toRow: (
			/** @type {boolean | number | string} */ value,
			/** @type {Record<string, unknown>} */ row
		) => {
			row.semitone = Number(value);
		}
	},
	{
		id: 'detune',
		kind: 'integer',
		min: -4095,
		max: 4095,
		defaultValue: 1,
		toRow: (
			/** @type {boolean | number | string} */ value,
			/** @type {Record<string, unknown>} */ row
		) => {
			row.detune = Number(value);
		}
	}
];

/**
 * @param {object} instrument
 */
export function resolveAyMixerMacros(instrument) {
	return resolveStoredMacros(
		/** @type {{ macros?: unknown }} */ (instrument).macros,
		AY_MIXER_FIELDS
	);
}

/**
 * @param {object} instrument
 */
export function resolveAyTimerMacros(instrument) {
	return resolveStoredMacros(
		/** @type {{ timerMacros?: unknown }} */ (instrument).timerMacros,
		AY_TIMER_FIELDS
	);
}

/**
 * @param {object} instrument
 * @param {number} tick
 * @param {number} [releaseTick]
 * @returns {Record<string, any>}
 */
export function sampleAyMixerRow(instrument, tick, releaseTick = INSTRUMENT_MACRO_NO_RELEASE) {
	return sampleStoredMacroRow(
		resolveAyMixerMacros(instrument),
		tick,
		AY_MIXER_FIELDS,
		releaseTick
	);
}

/**
 * @param {object} instrument
 * @param {number} tick
 * @param {number} [releaseTick]
 * @returns {import('./ay-instrument-utils.js').AyTimerRow}
 */
export function sampleAyTimerRow(instrument, tick, releaseTick = INSTRUMENT_MACRO_NO_RELEASE) {
	return resolveSidSyncbuzzerExclusive(
		/** @type {import('./ay-instrument-utils.js').AyTimerRow} */ (
			sampleStoredMacroRow(
				resolveAyTimerMacros(instrument),
				tick,
				AY_TIMER_FIELDS,
				releaseTick
			)
		)
	);
}
