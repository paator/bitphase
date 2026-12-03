import { SAA_ENVELOPE_SHAPE_VALUES, saaMigrateLegacyEnvelope } from './saa-levels.js';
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
const SAA_MIXER_FIELDS = [
	{ id: 'left', kind: 'integer', min: 0, max: 15, defaultValue: 15 },
	{ id: 'right', kind: 'integer', min: 0, max: 15, defaultValue: 15 },
	{
		id: 'amplitudeSlide',
		kind: 'enum',
		min: AMPLITUDE_SLIDE_DOWN,
		max: AMPLITUDE_SLIDE_UP,
		defaultValue: AMPLITUDE_SLIDE_OFF,
		normalizeValue: normalizeAmplitudeSlide,
		toRow: writeAmplitudeSlide
	},
	{ id: 'tone', kind: 'boolean', defaultValue: true },
	{ id: 'toneAdd', kind: 'integer', min: -2048, max: 2047, defaultValue: 0 },
	{ id: 'toneAccumulation', kind: 'boolean', defaultValue: false },
	{ id: 'noise', kind: 'boolean', defaultValue: false },
	{ id: 'noiseAdd', kind: 'integer', min: -3, max: 3, defaultValue: 0 },
	{ id: 'noiseAccumulation', kind: 'boolean', defaultValue: false },
	{
		id: 'envelopeShape',
		kind: 'integer',
		min: 0,
		max: 0x83,
		defaultValue: 0,
		allowedValues: SAA_ENVELOPE_SHAPE_VALUES,
		normalizeValue: (value) => saaMigrateLegacyEnvelope(Number(value) | 0)
	},
	{ id: 'retriggerEnvelope', kind: 'boolean', defaultValue: false }
];

/**
 * @param {object} instrument
 */
export function resolveSaaMixerMacros(instrument) {
	return resolveStoredMacros(
		/** @type {{ macros?: unknown }} */ (instrument).macros,
		SAA_MIXER_FIELDS
	);
}

/**
 * @param {object} instrument
 * @param {number} tick
 * @param {number} [releaseTick]
 * @returns {Record<string, any>}
 */
export function sampleSaaMixerRow(instrument, tick, releaseTick = INSTRUMENT_MACRO_NO_RELEASE) {
	return sampleStoredMacroRow(
		resolveSaaMixerMacros(instrument),
		tick,
		SAA_MIXER_FIELDS,
		releaseTick
	);
}
