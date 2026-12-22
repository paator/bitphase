import type { Pattern, SongSequence } from '../../models/song';

const KEEP_NOISE = 0;
const EXPLICIT_ZERO_NOISE = -1;

type NoiseSequence = Pick<SongSequence, 'patternOrder' | 'loopPointId'>;
type NextNoise = (cell: number, previous: number) => number;

function noiseCell(pattern: Pattern, row: number): number {
	return Number(pattern.patternRows[row].noiseValue ?? KEEP_NOISE);
}

function heldNoise(cell: number, previous: number): number {
	return cell === KEEP_NOISE ? previous : Math.max(0, cell);
}

function pt3Noise(cell: number): number {
	return Math.max(0, cell);
}

function collectStartingNoise(
	patterns: readonly Pattern[],
	{ patternOrder, loopPointId }: NoiseSequence,
	nextNoise: NextNoise
): Map<number, number[]> {
	const patternsById = new Map(patterns.map((pattern) => [pattern.id, pattern]));
	const starts = new Map<number, number[]>();
	let noise = 0;
	for (const id of [...patternOrder, ...patternOrder.slice(loopPointId)]) {
		const pattern = patternsById.get(id);
		if (!pattern) continue;
		starts.set(id, [...(starts.get(id) ?? []), noise]);
		for (let row = 0; row < pattern.length; row++) {
			noise = nextNoise(noiseCell(pattern, row), noise);
		}
	}
	return starts;
}

export function mostFrequent(values: readonly number[]): number {
	const counts = new Map<number, number>();
	for (const value of values) counts.set(value, (counts.get(value) ?? 0) + 1);
	return [...counts].reduce((best, entry) => (entry[1] > best[1] ? entry : best))[0];
}

export function writeHeldNoiseForPt3(patterns: Pattern[], sequence: NoiseSequence): void {
	const starts = collectStartingNoise(patterns, sequence, heldNoise);
	for (const pattern of patterns) {
		let noise = mostFrequent(starts.get(pattern.id) ?? [0]);
		for (const [row, cells] of pattern.patternRows.entries()) {
			noise = heldNoise(noiseCell(pattern, row), noise);
			cells.noiseValue = noise;
		}
	}
}

export function writeExplicitZeroNoise(patterns: Pattern[], sequence: NoiseSequence): void {
	const starts = collectStartingNoise(patterns, sequence, pt3Noise);
	for (const pattern of patterns) {
		let previousIsZero = (starts.get(pattern.id) ?? [1]).every((noise) => noise === 0);
		for (const [row, cells] of pattern.patternRows.entries()) {
			const noise = pt3Noise(noiseCell(pattern, row));
			if (noise === 0) cells.noiseValue = previousIsZero ? KEEP_NOISE : EXPLICIT_ZERO_NOISE;
			previousIsZero = noise === 0;
		}
	}
}
