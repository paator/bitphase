export type GridCell<T> = { item: T; index: number };

export function computeGridRows<T>(
	items: readonly T[],
	availableHeight: number,
	rowHeight: number,
	buttonBarHeight: number
): GridCell<T>[][] {
	const visibleRows = Math.max(1, Math.floor((availableHeight - buttonBarHeight) / rowHeight));
	const itemsPerRow = Math.ceil(items.length / visibleRows);
	const cells = items.map((item, index) => ({ item, index }));
	const rows: GridCell<T>[][] = [];
	for (let start = 0; start < cells.length; start += itemsPerRow) {
		rows.push(cells.slice(start, start + itemsPerRow));
	}
	return rows;
}
