import { describe, expect, it } from 'vitest';
import { writeExplicitZeroNoise, writeHeldNoiseForPt3 } from '@/lib/chips/ay/pt3-noise';
import { AY_CHIP_SCHEMA } from '@/lib/chips/ay/schema';
import { Pattern } from '@/lib/models/song';

function makePattern(id: number, noise: number[]): Pattern {
	const pattern = new Pattern(id, noise.length, AY_CHIP_SCHEMA);
	noise.forEach((value, row) => (pattern.patternRows[row].noiseValue = value));
	return pattern;
}

function cells(patterns: Pattern[]): unknown[][] {
	return patterns.map((pattern) => pattern.patternRows.map((row) => row.noiseValue));
}

describe('PT3 noise conversion', () => {
	it('writes kept noise into every row for PT3 mode, across patterns', () => {
		const patterns = [
			makePattern(0, [6, 0, -1, 0]),
			makePattern(1, [9, 0]),
			makePattern(2, [0, 3])
		];
		writeHeldNoiseForPt3(patterns, { patternOrder: [0, 1, 2], loopPointId: 1 });
		expect(cells(patterns)).toEqual([
			[6, 6, 0, 0],
			[9, 9],
			[9, 3]
		]);
	});

	it('uses the most common starting noise for a repeated pattern', () => {
		const patterns = [makePattern(0, [4]), makePattern(1, [0, 0]), makePattern(2, [8])];
		writeHeldNoiseForPt3(patterns, { patternOrder: [0, 1, 2, 1, 2, 1], loopPointId: 5 });
		expect(cells(patterns)[1]).toEqual([8, 8]);
	});

	it('writes an explicit zero only where noise returns to zero', () => {
		const patterns = [
			makePattern(0, [0, 6, 0, 0]),
			makePattern(1, [0, 7]),
			makePattern(2, [0, 0]),
			makePattern(3, [0, 0])
		];
		writeExplicitZeroNoise(patterns, { patternOrder: [0, 1, 2], loopPointId: 1 });
		expect(cells(patterns)).toEqual([
			[0, 6, -1, 0],
			[0, 7],
			[-1, 0],
			[-1, 0]
		]);
	});
});
