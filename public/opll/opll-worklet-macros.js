import {
	INSTRUMENT_MACRO_NO_RELEASE,
	resolveStoredMacros,
	sampleStoredMacroRow
} from '../tracker/tracker-instrument-macros.js';

/** @type {import('../tracker/tracker-instrument-macros.js').WorkletMacroField[]} */
export const OPLL_MACRO_FIELDS = [
	{ id: 'volume', kind: 'integer', min: 0, max: 15, defaultValue: 15 },
	{ id: 'toneAdd', kind: 'integer', min: -2048, max: 2047, defaultValue: 0 },
	{ id: 'toneAccumulation', kind: 'boolean', defaultValue: false },
	{ id: 'patch', kind: 'integer', min: 0, max: 15, defaultValue: 0 },
	{ id: 'brightness', kind: 'integer', min: -63, max: 63, defaultValue: 0 },
	{ id: 'feedback', kind: 'integer', min: -1, max: 7, defaultValue: -1 },
	{ id: 'modulatorMultiplier', kind: 'integer', min: -1, max: 15, defaultValue: -1 },
	{ id: 'sustain', kind: 'boolean', defaultValue: false },
	{ id: 'retrigger', kind: 'boolean', defaultValue: false }
];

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
