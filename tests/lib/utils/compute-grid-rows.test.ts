import { describe, expect, it } from 'vitest';
import { computeGridRows } from '@/lib/utils/compute-grid-rows';

const ROW_HEIGHT = 10;
const BUTTON_BAR_HEIGHT = 5;
const rowsFor = (items: string[], visibleRows: number) =>
	computeGridRows(
		items,
		visibleRows * ROW_HEIGHT + BUTTON_BAR_HEIGHT,
		ROW_HEIGHT,
		BUTTON_BAR_HEIGHT
	);

describe('computeGridRows', () => {
	it('fills the visible rows with the items and their positions', () => {
		expect(rowsFor(['a', 'b', 'c'], 2)).toEqual([
			[
				{ item: 'a', index: 0 },
				{ item: 'b', index: 1 }
			],
			[{ item: 'c', index: 2 }]
		]);
	});

	it('keeps one row when the list is too low for any', () => {
		expect(rowsFor(['a', 'b'], 0)).toHaveLength(1);
	});

	it('has no rows without items', () => {
		expect(rowsFor([], 3)).toEqual([]);
	});
});
