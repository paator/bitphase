import type { Pattern } from '../../models/song';
import type { GenericChannel } from '../../models/song/generic';
import { partLanes } from '../../chips/composite/part-lanes';
import type { PatternConverter } from '../../chips/base/adapter';
import type { Chip } from '../../chips/types';
import { PatternFieldDetection } from './editing/pattern-field-detection';
import type { EditingContext } from './editing/editing-context';

export interface ChannelSwapContext {
	pattern: Pattern;
	getCellPositions: (rowString: string, row: number) => { fieldKey?: string; charIndex: number }[];
	getPatternRowData: (pattern: Pattern, row: number) => string;
	createEditingContext: (pattern: Pattern, row: number, col: number) => EditingContext;
	converter: PatternConverter;
	schema: Chip['schema'];
	virtualChannelMap?: Record<number, number>;
}

type SelectedCells = Map<number, Map<string, Set<number>>>;

export interface SelectionBounds {
	minRow: number;
	maxRow: number;
	minCol: number;
	maxCol: number;
}

function deepCopy<T>(value: T): T {
	if (value === null || value === undefined) {
		return value;
	}
	if (typeof value === 'object') {
		return JSON.parse(JSON.stringify(value)) as T;
	}
	return value;
}

function wrapIndex(index: number, length: number): number {
	return (index + length) % length;
}

function collectSelectionInfo(
	bounds: SelectionBounds,
	context: ChannelSwapContext
): {
	channelIndices: Set<number>;
	cellsByRowAndField: SelectedCells;
} {
	const { getCellPositions, getPatternRowData, createEditingContext } = context;
	const channelIndices = new Set<number>();
	const cellsByRowAndField: SelectedCells = new Map();

	for (let row = bounds.minRow; row <= bounds.maxRow && row < context.pattern.length; row++) {
		const rowString = context.getPatternRowData(context.pattern, row);
		const cellPositions = getCellPositions(rowString, row);
		const fieldMap = new Map<string, Set<number>>();

		for (let col = bounds.minCol; col <= bounds.maxCol && col < cellPositions.length; col++) {
			const editingContext = createEditingContext(context.pattern, row, col);
			const fieldInfo = PatternFieldDetection.detectFieldAtCursor(editingContext);
			if (!fieldInfo || fieldInfo.isGlobal) continue;

			channelIndices.add(fieldInfo.channelIndex);
			const channelSet = fieldMap.get(fieldInfo.fieldKey) ?? new Set<number>();
			channelSet.add(fieldInfo.channelIndex);
			fieldMap.set(fieldInfo.fieldKey, channelSet);
		}

		if (fieldMap.size > 0) {
			cellsByRowAndField.set(row, fieldMap);
		}
	}

	return { channelIndices, cellsByRowAndField };
}

type SwapDirection = -1 | 1;

export class ChannelSwapService {
	static swapChannelsLeft(
		pattern: Pattern,
		bounds: SelectionBounds,
		context: ChannelSwapContext
	): Pattern {
		return this.swapChannels(pattern, bounds, context, -1);
	}

	static swapChannelsRight(
		pattern: Pattern,
		bounds: SelectionBounds,
		context: ChannelSwapContext
	): Pattern {
		return this.swapChannels(pattern, bounds, context, 1);
	}

	private static swapChannels(
		pattern: Pattern,
		bounds: SelectionBounds,
		context: ChannelSwapContext,
		direction: SwapDirection
	): Pattern {
		const { channelIndices, cellsByRowAndField } = collectSelectionInfo(bounds, context);
		if (channelIndices.size === 0) return pattern;

		const generic = context.converter.toGeneric(pattern);
		for (const { start, end } of partLanes(context.schema, context.virtualChannelMap)) {
			const channels = generic.channels.slice(start, end);
			const selected = [...channelIndices]
				.map((index) => index - start)
				.filter((index) => index >= 0 && index < channels.length);
			if (channelIndices.size >= 2 && selected.length > 0) {
				this.rotateChannels(channels, cellsByRowAndField, direction);
			} else if (selected.length > 0) {
				this.swapWithNeighbour(channels, selected[0]!, cellsByRowAndField, direction);
			}
		}
		return context.converter.fromGeneric(generic);
	}

	private static rotateChannels(
		channels: readonly GenericChannel[],
		cellsByRowAndField: SelectedCells,
		direction: SwapDirection
	): void {
		for (const [row, fieldMap] of cellsByRowAndField) {
			for (const fieldKey of fieldMap.keys()) {
				const values = channels.map(({ rows }) => deepCopy(rows[row]![fieldKey]));
				channels.forEach(({ rows }, index) => {
					rows[row]![fieldKey] = values[wrapIndex(index - direction, channels.length)];
				});
			}
		}
	}

	private static swapWithNeighbour(
		channels: readonly GenericChannel[],
		selected: number,
		cellsByRowAndField: SelectedCells,
		direction: SwapDirection
	): void {
		const channel = channels[selected]!;
		const neighbour = channels[wrapIndex(selected + direction, channels.length)]!;
		for (const [row, fieldMap] of cellsByRowAndField) {
			const from = channel.rows[row]!;
			const to = neighbour.rows[row]!;
			for (const fieldKey of fieldMap.keys()) {
				const value = deepCopy(from[fieldKey]);
				from[fieldKey] = deepCopy(to[fieldKey]);
				to[fieldKey] = value;
			}
		}
	}
}
