import {
	INSTRUMENT_MACRO_NO_RELEASE,
	resolveStoredMacros,
	sampleStoredMacroRow
} from '../tracker/tracker-instrument-macros.js';
import { OPLL_VOICE_FIELDS, overrideOpllVoiceField } from './opll-voice-fields.js';

/** @type {import('../tracker/tracker-instrument-macros.js').WorkletMacroField[]} */
export const OPLL_MACRO_FIELDS = [
	{ id: 'volume', kind: 'integer', min: 0, max: 15, defaultValue: 15 },
	{ id: 'amplitudeSlide', kind: 'enum', min: -1, max: 1, defaultValue: 0 },
	{ id: 'toneAdd', kind: 'integer', min: -2048, max: 2047, defaultValue: 0 },
	{ id: 'toneAccumulation', kind: 'boolean', defaultValue: false },
	{ id: 'patch', kind: 'integer', min: 0, max: 15, defaultValue: 0 },
	{ id: 'brightness', kind: 'integer', min: -63, max: 63, defaultValue: 0 },
	{ id: 'sustain', kind: 'boolean', defaultValue: false },
	{ id: 'retrigger', kind: 'boolean', defaultValue: false },
	...OPLL_VOICE_FIELDS.map(({ id, max }) => ({
		id,
		kind: /** @type {const} */ ('integer'),
		min: -1,
		max,
		defaultValue: -1
	}))
];

/**
 * @param {number[]} voice
 * @param {Record<string, any>} row
 */
export function applyOpllVoiceMacros(voice, row) {
	for (const field of OPLL_VOICE_FIELDS) overrideOpllVoiceField(voice, field, row[field.id]);
}

/** @type {WeakMap<object, ReturnType<typeof resolveStoredMacros>>} */
const resolvedMacros = new WeakMap();

/**
 * @param {{ macros?: unknown }} instrument
 * @param {number} tick
 * @param {number} [releaseTick]
 * @returns {Record<string, any>}
 */
export function sampleOpllMacroRow(instrument, tick, releaseTick = INSTRUMENT_MACRO_NO_RELEASE) {
	let macros = resolvedMacros.get(instrument);
	if (!macros) {
		macros = resolveStoredMacros(instrument.macros, OPLL_MACRO_FIELDS);
		resolvedMacros.set(instrument, macros);
	}
	return sampleStoredMacroRow(macros, tick, OPLL_MACRO_FIELDS, releaseTick);
}
