import { OPLL_CLOCK_DIVIDER, OPLL_STEPS_PER_SEMITONE, OPLL_TUNING_A440 } from './opll-constants.js';

const STEPS_PER_OCTAVE = OPLL_STEPS_PER_SEMITONE * 12;
const FNUM_MAX = 511;
const BLOCK_MAX = 7;
const FNUM_ROUNDING_TO_ZERO = 0.49;

/** @param {number} value tuning value, larger is lower */
export function opllTuningFrequency(value) {
	return 440 * 2 ** ((OPLL_TUNING_A440 - value) / STEPS_PER_OCTAVE);
}

/** @param {number} frequency Hz */
function opllTuningValue(frequency) {
	return OPLL_TUNING_A440 - STEPS_PER_OCTAVE * Math.log2(frequency / 440);
}

/** @param {number} clockRate */
export function opllTuningLimits(clockRate) {
	return {
		lowest: Math.ceil(opllTuningValue(opllChipFrequency(FNUM_ROUNDING_TO_ZERO, 0, clockRate))),
		highest: Math.floor(opllTuningValue(opllChipFrequency(FNUM_MAX, BLOCK_MAX, clockRate)))
	};
}

/**
 * Picks the highest F-number that fits, which gives the finest pitch steps.
 *
 * @param {number} frequency Hz
 * @param {number} clockRate
 * @param {{ fnum: number, block: number }} target
 */
export function writeOpllPitch(frequency, clockRate, target) {
	const base = (frequency * 2 ** 19 * OPLL_CLOCK_DIVIDER) / clockRate;
	let block = 0;
	let fnum = base;
	while (Math.round(fnum) > FNUM_MAX && block < BLOCK_MAX) {
		fnum /= 2;
		block++;
	}
	target.fnum = Math.min(FNUM_MAX, Math.round(fnum));
	target.block = block;
}

/**
 * @param {number} fnum
 * @param {number} block
 * @param {number} clockRate
 */
export function opllChipFrequency(fnum, block, clockRate) {
	return (fnum * 2 ** (block - 19) * clockRate) / OPLL_CLOCK_DIVIDER;
}
