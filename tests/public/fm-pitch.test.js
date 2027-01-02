import { describe, expect, it } from 'vitest';
import { OPLL_PITCH } from '../../public/opll/opll-pitch.js';
import { FM_TUNING_A440, FmPitch, fmTuningFrequency } from '../../public/ymfm/fm-pitch.js';

const YM2413_CLOCK = 3_579_545;
const YM2203_CLOCK = 3_500_000;
const YM2203_PITCH = new FmPitch({ fnumMax: 2047, phaseBits: 21, clockDivider: 72 });

describe('FM pitch', () => {
	it.each([
		['YM2413', OPLL_PITCH, YM2413_CLOCK, 2],
		['YM2203', YM2203_PITCH, YM2203_CLOCK, 0.5]
	])('writes A4 for the %s in its own number format', (_, pitch, clockRate, maxError) => {
		const target = { fnum: 0, block: 0 };
		pitch.write(fmTuningFrequency(FM_TUNING_A440), clockRate, target);
		expect(target.fnum).toBeGreaterThan(pitch.fnumMax / 2);
		const played = pitch.frequency(target.fnum, target.block, clockRate);
		expect(Math.abs(played - 440)).toBeLessThan(maxError);
	});

	it('plays the same pitch from a locked block, up to the limit of the block', () => {
		const target = { fnum: 0, block: 0 };
		YM2203_PITCH.write(440, YM2203_CLOCK, target, 6);
		expect(target.block).toBe(6);
		expect(
			Math.abs(YM2203_PITCH.frequency(target.fnum, target.block, YM2203_CLOCK) - 440)
		).toBeLessThan(1);

		YM2203_PITCH.write(440, YM2203_CLOCK, target, 2);
		expect(target).toEqual({ fnum: 2047, block: 2 });
	});

	it('holds the highest pitch the chip can play', () => {
		const target = { fnum: 0, block: 0 };
		OPLL_PITCH.write(100_000, YM2413_CLOCK, target);
		expect(target).toEqual({ fnum: 511, block: 7 });
	});
});
