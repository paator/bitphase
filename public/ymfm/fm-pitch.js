export const FM_STEPS_PER_SEMITONE = 16;
export const FM_LOWEST_OCTAVE = -5;
export const FM_TUNING_A440 = 1056;

const STEPS_PER_OCTAVE = FM_STEPS_PER_SEMITONE * 12;
const BLOCK_MAX = 7;
const FNUM_ROUNDING_TO_ZERO = 0.49;

/** @param {number} value */
export function fmTuningFrequency(value) {
	return 440 * 2 ** ((FM_TUNING_A440 - value) / STEPS_PER_OCTAVE);
}

/** @param {number} frequency */
function fmTuningValue(frequency) {
	return FM_TUNING_A440 - STEPS_PER_OCTAVE * Math.log2(frequency / 440);
}

export class FmPitch {
	/** @param {{ fnumMax: number, phaseBits: number, clockDivider: number }} format */
	constructor({ fnumMax, phaseBits, clockDivider }) {
		this.fnumMax = fnumMax;
		this.phaseBits = phaseBits;
		this.clockDivider = clockDivider;
	}

	/**
	 * @param {number} fnum
	 * @param {number} block
	 * @param {number} clockRate
	 */
	frequency(fnum, block, clockRate) {
		return (fnum * 2 ** (block - this.phaseBits) * clockRate) / this.clockDivider;
	}

	/** @param {number} clockRate */
	tuningLimits(clockRate) {
		return {
			lowest: Math.ceil(fmTuningValue(this.frequency(FNUM_ROUNDING_TO_ZERO, 0, clockRate))),
			highest: Math.floor(fmTuningValue(this.frequency(this.fnumMax, BLOCK_MAX, clockRate)))
		};
	}

	/**
	 * @param {number} frequency
	 * @param {number} clockRate
	 * @param {{ fnum: number, block: number }} target
	 */
	write(frequency, clockRate, target) {
		let fnum = (frequency * 2 ** this.phaseBits * this.clockDivider) / clockRate;
		let block = 0;
		while (Math.round(fnum) > this.fnumMax && block < BLOCK_MAX) {
			fnum /= 2;
			block++;
		}
		target.fnum = Math.min(this.fnumMax, Math.round(fnum));
		target.block = block;
	}
}
