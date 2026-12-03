import {
	INSTRUMENT_MACRO_NO_RELEASE,
	resolveStoredMacros,
	sampleStoredMacroRow
} from '../tracker/tracker-instrument-macros.js';

/** @type {import('../tracker/tracker-instrument-macros.js').WorkletMacroField[]} */
const NES_APU_FIELDS = [
	{ id: 'volumeOrRate', kind: 'integer', min: 0, max: 15, defaultValue: 15 },
	{ id: 'envelope', kind: 'boolean', defaultValue: false },
	{ id: 'retrigger', kind: 'boolean', defaultValue: false },
	{ id: 'pulseWidth', kind: 'integer', min: 0, max: 3, defaultValue: 2 },
	{ id: 'toneAdd', kind: 'integer', min: -4096, max: 4095, defaultValue: 0 },
	{ id: 'toneAccumulation', kind: 'boolean', defaultValue: false },
	{ id: 'sweep', kind: 'boolean', defaultValue: false },
	{ id: 'sweepRate', kind: 'integer', min: 0, max: 7, defaultValue: 0 },
	{ id: 'sweepShift', kind: 'integer', min: -7, max: 7, defaultValue: 0 },
	{ id: 'soundLength', kind: 'integer', min: 0, max: 511, defaultValue: 0 }
];

/**
 * @param {object} instrument
 */
export function resolveNesApuMacros(instrument) {
	return resolveStoredMacros(/** @type {{ macros?: unknown }} */ (instrument).macros, NES_APU_FIELDS);
}

/**
 * @param {object} instrument
 * @param {number} tick
 * @param {number} [releaseTick]
 */
export function sampleNesApuRow(instrument, tick, releaseTick = INSTRUMENT_MACRO_NO_RELEASE) {
	return sampleStoredMacroRow(resolveNesApuMacros(instrument), tick, NES_APU_FIELDS, releaseTick);
}
