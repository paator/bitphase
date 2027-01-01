/** @typedef {{ id: string, byte: number, shift: number, max: number }} OpllVoiceField */

/**
 * @param {'modulator' | 'carrier'} name
 * @param {number} index
 * @returns {OpllVoiceField[]}
 */
const operatorFields = (name, index) => [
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

/** @type {OpllVoiceField[]} */
export const OPLL_VOICE_FIELDS = [
	{ id: 'feedback', byte: 3, shift: 0, max: 7 },
	...operatorFields('modulator', 0),
	...operatorFields('carrier', 1)
];

/**
 * @param {number[]} voice
 * @param {OpllVoiceField} field
 * @param {number} value
 */
export function overrideOpllVoiceField(voice, { byte, shift, max }, value) {
	if (value >= 0) voice[byte] = (voice[byte] & ~(max << shift)) | (value << shift);
}
