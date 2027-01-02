import {
	OPN_ALGORITHM_BYTE,
	OPN_LEVEL_MAX,
	OPN_OPERATOR_BYTES,
	OPN_OPERATOR_COUNT,
	OPN_VOICE_BYTES
} from './opn-constants.js';
import { FM_BLOCK_MAX } from '../ymfm/fm-pitch.js';
import { clampVoiceInteger } from '../ymfm/ymfm-voice-values.js';

/**
 * @typedef {{
 *   enabled: boolean,
 *   detune: number, mult: number, level: number, keyScale: number,
 *   ar: number, dr: number, sr: number, sl: number, rr: number,
 *   ssgEg: number
 * }} OpnOperator
 * @typedef {{
 *   algorithm: number, feedback: number, block: number | null,
 *   operators: OpnOperator[]
 * }} OpnInstrument
 */

export const OPN_DETUNE_MAX = 3;
export const OPN_SSG_EG_MODE_COUNT = 8;
const DETUNE_SIGN = 4;
const SSG_EG_ENABLE = 8;

/** @type {OpnOperator} */
const DEFAULT_OPERATOR = {
	enabled: true,
	detune: 0,
	mult: 1,
	level: 0,
	keyScale: 0,
	ar: 31,
	dr: 10,
	sr: 4,
	sl: 2,
	rr: 7,
	ssgEg: 0
};

/** @type {OpnInstrument} */
const DEFAULT_INSTRUMENT = {
	algorithm: 4,
	feedback: 4,
	block: null,
	operators: [
		{ ...DEFAULT_OPERATOR, level: 32, detune: 1 },
		DEFAULT_OPERATOR,
		{ ...DEFAULT_OPERATOR, level: 40, mult: 2, detune: -1 },
		DEFAULT_OPERATOR
	]
};

/** @param {number} detune */
export function encodeOpnDetune(detune) {
	return detune < 0 ? DETUNE_SIGN - detune : detune;
}

/** @param {number} mode */
export function encodeOpnSsgEg(mode) {
	return mode > 0 ? SSG_EG_ENABLE | (mode - 1) : 0;
}

/** @param {unknown} value */
function asRecord(value) {
	return /** @type {Record<string, any>} */ (value && typeof value === 'object' ? value : {});
}

/** @param {unknown} value */
function clampDetune(value) {
	return (
		clampVoiceInteger(
			typeof value === 'number' ? value + OPN_DETUNE_MAX : value,
			OPN_DETUNE_MAX * 2,
			OPN_DETUNE_MAX
		) - OPN_DETUNE_MAX
	);
}

/** @param {unknown} value */
function normalizeBlock(value) {
	return typeof value === 'number' ? clampVoiceInteger(value, FM_BLOCK_MAX, 0) : null;
}

/**
 * @param {unknown} value
 * @param {OpnOperator} fallback
 * @returns {OpnOperator}
 */
function normalizeOperator(value, fallback) {
	const source = asRecord(value);
	return {
		enabled: typeof source.enabled === 'boolean' ? source.enabled : fallback.enabled,
		detune: source.detune === undefined ? fallback.detune : clampDetune(source.detune),
		mult: clampVoiceInteger(source.mult, 15, fallback.mult),
		level: clampVoiceInteger(source.level, OPN_LEVEL_MAX, fallback.level),
		keyScale: clampVoiceInteger(source.keyScale, 3, fallback.keyScale),
		ar: clampVoiceInteger(source.ar, 31, fallback.ar),
		dr: clampVoiceInteger(source.dr, 31, fallback.dr),
		sr: clampVoiceInteger(source.sr, 31, fallback.sr),
		sl: clampVoiceInteger(source.sl, 15, fallback.sl),
		rr: clampVoiceInteger(source.rr, 15, fallback.rr),
		ssgEg: clampVoiceInteger(source.ssgEg, OPN_SSG_EG_MODE_COUNT, fallback.ssgEg)
	};
}

/**
 * @param {unknown} value
 * @returns {OpnInstrument}
 */
export function normalizeOpnInstrument(value) {
	const source = asRecord(value);
	const operators = Array.isArray(source.operators) ? source.operators : [];
	return {
		algorithm: clampVoiceInteger(source.algorithm, 7, DEFAULT_INSTRUMENT.algorithm),
		feedback: clampVoiceInteger(source.feedback, 7, DEFAULT_INSTRUMENT.feedback),
		block: normalizeBlock(source.block),
		operators: DEFAULT_INSTRUMENT.operators.map((fallback, index) =>
			normalizeOperator(operators[index], fallback)
		)
	};
}

/** @param {OpnInstrument} instrument */
export function opnBytesFromInstrument({ algorithm, feedback, operators }) {
	const bytes = new Array(OPN_VOICE_BYTES).fill(0);
	for (let index = 0; index < OPN_OPERATOR_COUNT; index++) {
		const operator = operators[index];
		const registers = [
			(encodeOpnDetune(operator.detune) << 4) | operator.mult,
			operator.level,
			(operator.keyScale << 6) | operator.ar,
			operator.dr,
			operator.sr,
			(operator.sl << 4) | operator.rr,
			encodeOpnSsgEg(operator.ssgEg)
		];
		registers.forEach((value, register) => {
			bytes[index * OPN_OPERATOR_BYTES + register] = value;
		});
	}
	bytes[OPN_ALGORITHM_BYTE] = (feedback << 3) | algorithm;
	return bytes;
}

/** @param {OpnInstrument} instrument */
export function opnEnabledOperators({ operators }) {
	return operators.reduce((mask, { enabled }, index) => mask | (enabled ? 1 << index : 0), 0);
}
