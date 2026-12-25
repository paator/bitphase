import { describe, expect, it, vi } from 'vitest';
import { AY_CHIP_SCHEMA } from '@/lib/chips/ay/schema';
import { Pattern } from '@/lib/models/song';
import { createPatternGridRows } from '@/lib/ui-rendering/pattern-grid-rows';

const parser = {
	parseRowString: () => [
		{ start: 0, end: 3, fieldKey: 'note', color: '#aaa' },
		{ start: 4, end: 6, fieldKey: 'instrument', color: '#bbb' }
	],
	getCellPositions: () => []
};

describe('pattern grid rows', () => {
	it('only prepares the entering row when the viewport advances by one', () => {
		const pattern = new Pattern(0, 64, AY_CHIP_SCHEMA);
		const format = vi.fn(() => 'C-4 ..');
		const getRow = createPatternGridRows([0], [pattern], new Map(), parser, format);
		for (let top = 0; top < 40; top++) {
			for (let i = top; i < top + 25; i++) getRow(pattern, 0, i);
		}
		expect(format).toHaveBeenCalledTimes(64);
	});

	it('keeps inherited note colors and bitmap keys separate for repeated patterns', () => {
		const shared = new Pattern(0, 1, AY_CHIP_SCHEMA);
		const other = new Pattern(1, 1, AY_CHIP_SCHEMA);
		other.channels[0].rows[0].instrument = 1;
		const getRow = createPatternGridRows(
			[0, 1, 0],
			[shared, other],
			new Map([['01', '#123456']]),
			parser,
			() => 'C-4 ..'
		);
		const first = getRow(shared, 0, 0);
		const second = getRow(shared, 2, 0);
		expect(first.segments[0].color).toBe('#aaa');
		expect(second.segments[0].color).toBe('#123456');
		expect(first.segmentKey).not.toEqual(second.segmentKey);
		expect(getRow(shared, 0, 0)).toBe(first);
	});
});
