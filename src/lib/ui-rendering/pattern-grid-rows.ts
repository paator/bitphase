import type { Pattern } from '../models/song';
import { Cache } from '../utils/memoize';
import {
	applyInstrumentColorsToSegments,
	createInstrumentCarryLookup
} from './instrument-pattern-colors';
import type {
	PatternEditorTextParser,
	FieldSegment,
	CellPosition
} from './pattern-editor-text-parser';

export function segmentKey(segments: readonly FieldSegment[]): string {
	return segments
		.map(({ start, end, color, fieldKey }) => `${start},${end},${color},${fieldKey}`)
		.join(';');
}

interface GridRow {
	rowString: string;
	segments: FieldSegment[];
	segmentKey: string;
	cellPositions: CellPosition[];
}

// Keep only static row content here. Selection, ghost opacity and mutes change independently.
export function createPatternGridRows(
	order: readonly number[],
	patterns: readonly Pattern[],
	colors: ReadonlyMap<string, string>,
	parser: Pick<PatternEditorTextParser, 'parseRowString' | 'getCellPositions'>,
	format: (pattern: Pattern, row: number) => string
) {
	const rows = new Cache<string, GridRow>(256);
	const carry = colors.size
		? createInstrumentCarryLookup(order, (id) => patterns.find((pattern) => pattern.id === id))
		: null;

	return (pattern: Pattern, orderIndex: number, row: number): GridRow => {
		// Repeated patterns can inherit different instruments from their predecessors.
		const key = `${orderIndex}:${pattern.id}:${row}`;
		const cached = rows.get(key);
		if (cached) return cached;

		const rowString = format(pattern, row);
		const parsed = parser.parseRowString(rowString, row);
		const segments = carry
			? applyInstrumentColorsToSegments(
					parsed,
					rowString,
					colors,
					carry.idsAt(orderIndex, row)
				)
			: parsed;
		const result = {
			rowString,
			segments,
			segmentKey: segmentKey(segments),
			cellPositions: parser.getCellPositions(rowString, row)
		};
		rows.set(key, result);
		return result;
	};
}
