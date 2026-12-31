import { OPLL_MODULATOR_LEVEL_MAX } from './opll-constants.js';

/**
 * @typedef {{
 *   am: boolean, vib: boolean, sustained: boolean, ksr: boolean,
 *   mult: number, ksl: number, halfSine: boolean,
 *   ar: number, dr: number, sl: number, rr: number
 * }} OpllOperator
 * @typedef {{
 *   feedback: number,
 *   level: number,
 *   modulator: OpllOperator,
 *   carrier: OpllOperator
 * }} OpllVoice
 * @typedef {{
 *   patch: number,
 *   sustain: boolean,
 *   drumPitch: 'fixed' | 'note',
 *   voice: OpllVoice
 * }} OpllInstrument
 */

export const OPLL_PATCH_BYTES = 8;
export const OPLL_CUSTOM_PATCH = 0;
export const OPLL_ROM_PATCH_COUNT = 15;
export const OPLL_DRUMS_PATCH = 16;

const DRUM_OF_SEMITONE = [0, 1, 2, 3];
const HI_HAT = 4;

/** @param {number} noteIndex */
export function opllDrumOfNote(noteIndex) {
	return DRUM_OF_SEMITONE[((noteIndex % 12) + 12) % 12] ?? HI_HAT;
}

export const OPLL_ROM_PATCHES = [
	{ name: 'Violin', bytes: [0x71, 0x61, 0x1e, 0x17, 0xef, 0x7f, 0x00, 0x17] },
	{ name: 'Guitar', bytes: [0x13, 0x41, 0x1a, 0x0d, 0xf8, 0xf7, 0x23, 0x13] },
	{ name: 'Piano', bytes: [0x13, 0x01, 0x99, 0x00, 0xf2, 0xc4, 0x11, 0x23] },
	{ name: 'Flute', bytes: [0x31, 0x61, 0x0e, 0x07, 0x98, 0x64, 0x70, 0x27] },
	{ name: 'Clarinet', bytes: [0x22, 0x21, 0x1e, 0x06, 0xbf, 0x76, 0x00, 0x28] },
	{ name: 'Oboe', bytes: [0x31, 0x22, 0x16, 0x05, 0xe0, 0x71, 0x0f, 0x18] },
	{ name: 'Trumpet', bytes: [0x21, 0x61, 0x1d, 0x07, 0x82, 0x8f, 0x10, 0x07] },
	{ name: 'Organ', bytes: [0x23, 0x21, 0x2d, 0x14, 0xff, 0x7f, 0x00, 0x07] },
	{ name: 'Horn', bytes: [0x41, 0x61, 0x1b, 0x06, 0x64, 0x65, 0x10, 0x17] },
	{ name: 'Synthesizer', bytes: [0x61, 0x61, 0x0b, 0x18, 0x85, 0xff, 0x81, 0x07] },
	{ name: 'Harpsichord', bytes: [0x13, 0x01, 0x83, 0x11, 0xfa, 0xe4, 0x10, 0x04] },
	{ name: 'Vibraphone', bytes: [0x17, 0x81, 0x23, 0x07, 0xf8, 0xf8, 0x22, 0x12] },
	{ name: 'Synth Bass', bytes: [0x61, 0x50, 0x0c, 0x05, 0xf2, 0xf5, 0x29, 0x42] },
	{ name: 'Acoustic Bass', bytes: [0x01, 0x01, 0x54, 0x03, 0xc3, 0x92, 0x03, 0x02] },
	{ name: 'Electric Guitar', bytes: [0x41, 0x41, 0x89, 0x03, 0xf1, 0xe5, 0x11, 0x13] }
];

/**
 * @param {unknown} value
 * @param {number} max
 * @param {number} fallback
 */
export function clampOpllInteger(value, max, fallback) {
	const parsed = typeof value === 'number' ? Math.round(value) : NaN;
	return Number.isFinite(parsed) ? Math.max(0, Math.min(max, parsed)) : fallback;
}

/**
 * @param {ArrayLike<number>} bytes
 * @returns {OpllVoice}
 */
export function opllVoiceFromBytes(bytes) {
	/**
	 * @param {number} index
	 * @returns {OpllOperator}
	 */
	const operator = (index) => ({
		am: (bytes[index] & 0x80) !== 0,
		vib: (bytes[index] & 0x40) !== 0,
		sustained: (bytes[index] & 0x20) !== 0,
		ksr: (bytes[index] & 0x10) !== 0,
		mult: bytes[index] & 15,
		ksl: bytes[2 + index] >> 6,
		halfSine: (bytes[3] & (0x08 << index)) !== 0,
		ar: bytes[4 + index] >> 4,
		dr: bytes[4 + index] & 15,
		sl: bytes[6 + index] >> 4,
		rr: bytes[6 + index] & 15
	});
	return {
		feedback: bytes[3] & 7,
		level: bytes[2] & 0x3f,
		modulator: operator(0),
		carrier: operator(1)
	};
}

/**
 * @param {OpllVoice} voice
 * @returns {number[]}
 */
export function opllBytesFromVoice(voice) {
	const { modulator, carrier } = voice;
	/** @param {OpllOperator} operator */
	const flags = (operator) =>
		(operator.am ? 0x80 : 0) |
		(operator.vib ? 0x40 : 0) |
		(operator.sustained ? 0x20 : 0) |
		(operator.ksr ? 0x10 : 0) |
		operator.mult;
	return [
		flags(modulator),
		flags(carrier),
		(modulator.ksl << 6) | voice.level,
		(carrier.ksl << 6) |
			(carrier.halfSine ? 0x10 : 0) |
			(modulator.halfSine ? 0x08 : 0) |
			voice.feedback,
		(modulator.ar << 4) | modulator.dr,
		(carrier.ar << 4) | carrier.dr,
		(modulator.sl << 4) | modulator.rr,
		(carrier.sl << 4) | carrier.rr
	];
}

/**
 * @param {number} patch
 * @returns {OpllVoice}
 */
export function opllRomVoice(patch) {
	return opllVoiceFromBytes(OPLL_ROM_PATCHES[patch - 1].bytes);
}

/**
 * @param {unknown} value
 * @param {OpllOperator} fallback
 * @returns {OpllOperator}
 */
function normalizeOperator(value, fallback) {
	const source = /** @type {Record<string, unknown>} */ (
		value && typeof value === 'object' ? value : {}
	);
	/** @param {'am' | 'vib' | 'sustained' | 'ksr' | 'halfSine'} key */
	const flag = (key) => (typeof source[key] === 'boolean' ? source[key] : fallback[key]);
	return {
		am: flag('am'),
		vib: flag('vib'),
		sustained: flag('sustained'),
		ksr: flag('ksr'),
		mult: clampOpllInteger(source.mult, 15, fallback.mult),
		ksl: clampOpllInteger(source.ksl, 3, fallback.ksl),
		halfSine: flag('halfSine'),
		ar: clampOpllInteger(source.ar, 15, fallback.ar),
		dr: clampOpllInteger(source.dr, 15, fallback.dr),
		sl: clampOpllInteger(source.sl, 15, fallback.sl),
		rr: clampOpllInteger(source.rr, 15, fallback.rr)
	};
}

const DEFAULT_PATCH = 3;

/**
 * @param {unknown} value
 * @returns {OpllInstrument}
 */
export function normalizeOpllInstrument(value) {
	const source = /** @type {Record<string, any>} */ (
		value && typeof value === 'object' ? value : {}
	);
	const patch = clampOpllInteger(source.patch, OPLL_DRUMS_PATCH, DEFAULT_PATCH);
	const isRomPatch = patch !== OPLL_CUSTOM_PATCH && patch !== OPLL_DRUMS_PATCH;
	const fallback = opllRomVoice(isRomPatch ? patch : DEFAULT_PATCH);
	const voice = source.voice && typeof source.voice === 'object' ? source.voice : {};
	return {
		patch,
		sustain: source.sustain === true,
		drumPitch: source.drumPitch === 'note' ? 'note' : 'fixed',
		voice: {
			feedback: clampOpllInteger(voice.feedback, 7, fallback.feedback),
			level: clampOpllInteger(voice.level, OPLL_MODULATOR_LEVEL_MAX, fallback.level),
			modulator: normalizeOperator(voice.modulator, fallback.modulator),
			carrier: normalizeOperator(voice.carrier, fallback.carrier)
		}
	};
}
