import {
	INSTRUMENT_MACRO_NO_RELEASE,
	resolveStoredMacros,
	sampleStoredMacroRow
} from '../tracker/tracker-instrument-macros.js';

/**
 * @param {'modulator' | 'carrier'} name
 * @param {number} index
 */
const operatorVoiceMacros = (name, index) => [
	{ id: `${name}Multiplier`, byte: index, shift: 0, max: 15 },
	{ id: `${name}KeyRate`, byte: index, shift: 4, max: 1 },
	{ id: `${name}Hold`, byte: index, shift: 5, max: 1 },
	{ id: `${name}Vibrato`, byte: index, shift: 6, max: 1 },
	{ id: `${name}Tremolo`, byte: index, shift: 7, max: 1 },
	{ id: `${name}KeyScale`, byte: 2 + index, shift: 6, max: 3 },
	{ id: `${name}HalfSine`, byte: 3, shift: 3 + index, max: 1 },
	{ id: `${name}Attack`, byte: 4 + index, shift: 4, max: 15 },
	{ id: `${name}Decay`, byte: 4 + index, shift: 0, max: 15 },
	{ id: `${name}Sustain`, byte: 6 + index, shift: 4, max: 15 },
	{ id: `${name}Release`, byte: 6 + index, shift: 0, max: 15 }
];

const VOICE_MACROS = [
	{ id: 'feedback', byte: 3, shift: 0, max: 7 },
	...operatorVoiceMacros('modulator', 0),
	...operatorVoiceMacros('carrier', 1)
];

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
	...VOICE_MACROS.map(({ id, max }) => ({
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
	for (const { id, byte, shift, max } of VOICE_MACROS) {
		const value = row[id];
		if (value >= 0) voice[byte] = (voice[byte] & ~(max << shift)) | (value << shift);
	}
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
