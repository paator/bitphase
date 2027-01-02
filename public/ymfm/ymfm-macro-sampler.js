import {
	INSTRUMENT_MACRO_NO_RELEASE,
	resolveStoredMacros,
	sampleStoredMacroRow
} from '../tracker/tracker-instrument-macros.js';

/** @typedef {import('../tracker/tracker-instrument-macros.js').WorkletMacroField} WorkletMacroField */

export class YmfmMacroSampler {
	/** @param {readonly WorkletMacroField[]} fields */
	constructor(fields) {
		this.fields = fields;
		/** @type {WeakMap<object, ReturnType<typeof resolveStoredMacros>>} */
		this.resolvedMacros = new WeakMap();
	}

	/**
	 * @param {{ macros?: unknown }} instrument
	 * @param {number} tick
	 * @param {number} [releaseTick]
	 * @returns {Record<string, any>}
	 */
	sample(instrument, tick, releaseTick = INSTRUMENT_MACRO_NO_RELEASE) {
		let macros = this.resolvedMacros.get(instrument);
		if (!macros) {
			macros = resolveStoredMacros(instrument.macros, this.fields);
			this.resolvedMacros.set(instrument, macros);
		}
		return sampleStoredMacroRow(macros, tick, this.fields, releaseTick);
	}
}
