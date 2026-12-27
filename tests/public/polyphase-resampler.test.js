import { describe, expect, it } from 'vitest';
import { PolyphaseResampler } from '../../public/audio/polyphase-resampler.js';

const FM_CHIP_RATE = 3_579_545 / 72;
const OUTPUT_RATES = [44100, 48000];

function render(resampler, sampleAt, count) {
	const output = [];
	let index = 0;
	for (let i = 0; i < count; i++) {
		for (let needed = resampler.advance(); needed > 0; needed--) {
			resampler.source.set(sampleAt(index++));
			resampler.push();
		}
		resampler.resample();
		output.push([...resampler.output]);
	}
	return { output, pulled: index };
}

function createResampler(outputRate, signalCount) {
	const resampler = new PolyphaseResampler(signalCount);
	resampler.configure(FM_CHIP_RATE, outputRate);
	return resampler;
}

/** Level in dB of the part of the samples at one frequency */
function levelAt(samples, frequency, rate) {
	let re = 0;
	let im = 0;
	let total = 0;
	samples.forEach((sample, i) => {
		const window = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / samples.length);
		re += sample * window * Math.cos((2 * Math.PI * frequency * i) / rate);
		im += sample * window * Math.sin((2 * Math.PI * frequency * i) / rate);
		total += window;
	});
	return 20 * Math.log10((2 * Math.hypot(re, im)) / total + 1e-12);
}

function renderTone(frequency, outputRate) {
	const tone = (i) => [Math.sin((2 * Math.PI * frequency * i) / FM_CHIP_RATE)];
	const { output } = render(createResampler(outputRate, 1), tone, 9000);
	return output.slice(1000).map(([sample]) => sample);
}

describe.each(OUTPUT_RATES)('polyphase resampler at %i Hz', (outputRate) => {
	it.each([1000, 10000, 15000, 18000])('keeps the level of a %i Hz tone', (frequency) => {
		const level = levelAt(renderTone(frequency, outputRate), frequency, outputRate);
		expect(Math.abs(level)).toBeLessThan(0.6);
	});

	it('keeps mirror images of high tones out of the audible range', () => {
		for (const frequency of [15000, 18000, 20000]) {
			const samples = renderTone(frequency, outputRate);
			for (const image of [FM_CHIP_RATE - frequency, FM_CHIP_RATE + frequency]) {
				const folded = Math.abs(image - outputRate * Math.round(image / outputRate));
				if (folded > 20000) continue;
				expect(levelAt(samples, folded, outputRate)).toBeLessThan(-80);
			}
		}
	});

	it('takes input samples at the input rate and keeps signals apart', () => {
		const { output, pulled } = render(createResampler(outputRate, 2), () => [0.5, -1], 20000);
		expect(pulled / 20000).toBeCloseTo(FM_CHIP_RATE / outputRate, 3);
		expect(output.at(-1)[0]).toBeCloseTo(0.5, 9);
		expect(output.at(-1)[1]).toBeCloseTo(-1, 9);
	});
});
