/**
 * @typedef {{
 *   id: string,
 *   byte: number,
 *   shift: number,
 *   max: number,
 *   mask?: number,
 *   encode?: (value: number) => number
 * }} YmfmVoiceField
 */

/**
 * @param {number[]} voice
 * @param {YmfmVoiceField} field
 * @param {number} value
 */
export function overrideYmfmVoiceField(voice, field, value) {
	if (!(value >= 0)) return;
	const { byte, shift, mask = field.max, encode } = field;
	voice[byte] = (voice[byte] & ~(mask << shift)) | ((encode?.(value) ?? value) << shift);
}

/**
 * @param {number[]} voice
 * @param {YmfmVoiceField[]} fields
 * @param {Record<string, any>} row
 */
export function applyYmfmVoiceMacros(voice, fields, row) {
	for (const field of fields) overrideYmfmVoiceField(voice, field, row[field.id]);
}

/**
 * @param {YmfmVoiceField[]} fields
 * @returns {import('../tracker/tracker-instrument-macros.js').WorkletMacroField[]}
 */
export function ymfmVoiceMacroFields(fields) {
	return fields.map(({ id, max }) => ({
		id,
		kind: /** @type {const} */ ('integer'),
		min: -1,
		max,
		defaultValue: -1
	}));
}
