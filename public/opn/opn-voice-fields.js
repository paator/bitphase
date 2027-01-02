import {
	OPN_ALGORITHM_BYTE,
	OPN_LEVEL_BYTE,
	OPN_LEVEL_MAX,
	OPN_OPERATOR_BYTES,
	OPN_OPERATOR_COUNT
} from './opn-constants.js';
import {
	encodeOpnDetune,
	encodeOpnSsgEg,
	OPN_DETUNE_MAX,
	OPN_SSG_EG_MODE_COUNT
} from './opn-patch.js';

/** @typedef {import('../ymfm/ymfm-voice-fields.js').YmfmVoiceField} YmfmVoiceField */

/** @type {YmfmVoiceField[]} */
const OPERATOR_FIELDS = [
	{ id: 'Multiplier', byte: 0, shift: 0, max: 15 },
	{
		id: 'Detune',
		byte: 0,
		shift: 4,
		max: OPN_DETUNE_MAX * 2,
		mask: 7,
		encode: (value) => encodeOpnDetune(value - OPN_DETUNE_MAX)
	},
	{ id: 'Level', byte: OPN_LEVEL_BYTE, shift: 0, max: OPN_LEVEL_MAX },
	{ id: 'Attack', byte: 2, shift: 0, max: 31 },
	{ id: 'KeyScale', byte: 2, shift: 6, max: 3 },
	{ id: 'Decay', byte: 3, shift: 0, max: 31 },
	{ id: 'SustainRate', byte: 4, shift: 0, max: 31 },
	{ id: 'Release', byte: 5, shift: 0, max: 15 },
	{ id: 'Sustain', byte: 5, shift: 4, max: 15 },
	{
		id: 'SsgEg',
		byte: 6,
		shift: 0,
		max: OPN_SSG_EG_MODE_COUNT,
		mask: 15,
		encode: encodeOpnSsgEg
	}
];

/**
 * @param {number} operator
 * @param {string} field
 */
export const opnOperatorFieldId = (operator, field) => `operator${operator + 1}${field}`;

/** @type {YmfmVoiceField[]} */
export const OPN_VOICE_FIELDS = [
	{ id: 'algorithm', byte: OPN_ALGORITHM_BYTE, shift: 0, max: 7 },
	{ id: 'feedback', byte: OPN_ALGORITHM_BYTE, shift: 3, max: 7 },
	...Array.from({ length: OPN_OPERATOR_COUNT }, (_, operator) =>
		OPERATOR_FIELDS.map((field) => ({
			...field,
			id: opnOperatorFieldId(operator, field.id),
			byte: operator * OPN_OPERATOR_BYTES + field.byte
		}))
	).flat()
];

/** @param {string} field */
export function opnOperatorFieldMax(field) {
	return OPERATOR_FIELDS.find(({ id }) => id === field)?.max ?? 0;
}
