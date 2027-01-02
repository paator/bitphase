export interface OctaveRange {
	min: number;
	max: number;
}

export const DEFAULT_OCTAVE_RANGE: OctaveRange = { min: 1, max: 8 };

export function octaveRangeNoteCount(range: OctaveRange): number {
	return (range.max - range.min + 1) * 12;
}

export function combinedOctaveRange(ranges: (OctaveRange | undefined)[]): OctaveRange {
	const known = ranges.map((range) => range ?? DEFAULT_OCTAVE_RANGE);
	if (known.length === 0) return DEFAULT_OCTAVE_RANGE;
	return {
		min: Math.min(...known.map((range) => range.min)),
		max: Math.max(...known.map((range) => range.max))
	};
}

export function nearestOctave(octave: number, range = DEFAULT_OCTAVE_RANGE): number {
	return Math.min(range.max, Math.max(range.min, octave));
}
