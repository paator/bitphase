import type { Pattern, Row, SongSequence } from '../../models/song';
import { isPatternEnvelopeShapeSet } from './instrument';
import { mostFrequent } from './pt3-noise';

const KEEP_TABLE = 0;
const TABLE_OFF = -1;
const ENVELOPE_OFF = 15;

type TableSequence = Pick<SongSequence, 'patternOrder' | 'loopPointId'>;

interface ChannelState {
	table: number;
	shape: number;
}

interface PlayState {
	channels: ChannelState[];
	period: number;
}

type NextTable = (row: Row, previous: number) => number;

function tableCell(row: Row): number {
	return Number(row.table ?? KEEP_TABLE);
}

function shapeCell(row: Row): number {
	return Number(row.envelopeShape ?? 0);
}

function heldTable(row: Row, previous: number): number {
	const table = tableCell(row);
	return table === KEEP_TABLE ? previous : Math.max(0, table);
}

function pt3Table(row: Row, previous: number): number {
	const table = tableCell(row);
	if (table > 0) return table;
	return shapeCell(row) > 0 ? 0 : previous;
}

function advance(state: PlayState, pattern: Pattern, row: number, nextTable: NextTable): void {
	const period = Number(pattern.patternRows[row].envelopeValue ?? 0);
	if (period > 0) state.period = period;
	for (const [index, { rows }] of pattern.channels.entries()) {
		const channel = state.channels[index];
		channel.table = nextTable(rows[row], channel.table);
		channel.shape = shapeCell(rows[row]) || channel.shape;
	}
}

function emptyState(channelCount: number): PlayState {
	return {
		channels: Array.from({ length: channelCount }, () => ({ table: 0, shape: 0 })),
		period: 0
	};
}

function collectStartingStates(
	patterns: readonly Pattern[],
	{ patternOrder, loopPointId }: TableSequence,
	nextTable: NextTable
): Map<number, PlayState[]> {
	const patternsById = new Map(patterns.map((pattern) => [pattern.id, pattern]));
	const starts = new Map<number, PlayState[]>();
	const state = emptyState(Math.max(0, ...patterns.map(({ channels }) => channels.length)));
	for (const id of [...patternOrder, ...patternOrder.slice(loopPointId)]) {
		const pattern = patternsById.get(id);
		if (!pattern) continue;
		starts.set(id, [...(starts.get(id) ?? []), structuredClone(state)]);
		for (let row = 0; row < pattern.length; row++) advance(state, pattern, row, nextTable);
	}
	return starts;
}

function usualState(states: readonly PlayState[] | undefined, channelCount: number): PlayState {
	if (!states) return emptyState(channelCount);
	return {
		channels: Array.from({ length: channelCount }, (_, index) => ({
			table: mostFrequent(states.map(({ channels }) => channels[index].table)),
			shape: mostFrequent(states.map(({ channels }) => channels[index].shape))
		})),
		period: mostFrequent(states.map(({ period }) => period))
	};
}

export function resolvePt3Table(row: Record<string, unknown>): Record<string, unknown> {
	if (Number(row.table ?? KEEP_TABLE) > 0) return row;
	return { ...row, table: Number(row.envelopeShape ?? 0) > 0 ? TABLE_OFF : KEEP_TABLE };
}

export function writeHeldTablesForPt3(patterns: Pattern[], sequence: TableSequence): void {
	const starts = collectStartingStates(patterns, sequence, heldTable);
	for (const pattern of patterns) {
		const state = usualState(starts.get(pattern.id), pattern.channels.length);
		for (let index = 0; index < pattern.length; index++) {
			const before = state.channels.map(({ table }) => table);
			advance(state, pattern, index, heldTable);
			const cells = pattern.patternRows[index];
			for (const [channel, { rows }] of pattern.channels.entries()) {
				const row = rows[index];
				const { table, shape } = state.channels[channel];
				if (tableCell(row) === TABLE_OFF && shapeCell(row) === 0 && before[channel] > 0) {
					row.envelopeShape = shape || ENVELOPE_OFF;
					if (isPatternEnvelopeShapeSet(shape) && Number(cells.envelopeValue ?? 0) <= 0) {
						cells.envelopeValue = state.period;
					}
				}
				if (shapeCell(row) > 0) row.table = table;
				else row.table = Math.max(KEEP_TABLE, tableCell(row));
			}
		}
	}
}

export function writeExplicitTableOff(patterns: Pattern[], sequence: TableSequence): void {
	const starts = collectStartingStates(patterns, sequence, pt3Table);
	for (const pattern of patterns) {
		const entries = starts.get(pattern.id);
		for (const [channel, { rows }] of pattern.channels.entries()) {
			let alreadyOff =
				entries?.every(({ channels }) => channels[channel].table === 0) ?? false;
			let held = alreadyOff ? 0 : 1;
			for (const row of rows) {
				held = pt3Table(row, held);
				if (tableCell(row) <= 0) {
					row.table = held === 0 && !alreadyOff ? TABLE_OFF : KEEP_TABLE;
				}
				alreadyOff = held === 0;
			}
		}
	}
}
