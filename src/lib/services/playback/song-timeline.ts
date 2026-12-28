import type { Table } from '../../models/project';
import type { Pattern } from '../../models/song';
import { PatternPass } from './pattern-pass';
import { createTempoRowClock } from './tempo-row-frames';

const SPEED_EFFECT_TYPE = 'S'.charCodeAt(0);

export interface SongTimelineInput {
	/** Patterns of the songs that share the order. The first one sets the row count. */
	patternsBySong: Pattern[][];
	patternOrder: number[];
	tables: Table[];
	initialSpeed: number;
	interruptFrequency: number;
	tempo: number;
}

export interface TimelineMoment {
	ticks: number;
	seconds: number;
}

interface SpeedState {
	speed: number;
	tableId: number;
	tablePosition: number;
}

const START: TimelineMoment = { ticks: 0, seconds: 0 };

function speedCommandAt(patterns: Pattern[], row: number) {
	let command: { parameter: number; tableIndex?: number } | null = null;
	for (const pattern of patterns) {
		if (row >= pattern.length) continue;
		for (const channel of pattern.channels) {
			for (const effect of channel.rows[row]?.effects ?? []) {
				if (effect && effect.effect === SPEED_EFFECT_TYPE) command = effect;
			}
		}
	}
	return command;
}

function nextTablePosition(position: number, table: Table): number {
	const next = position + 1;
	if (next < table.rows.length) return next;
	return table.loop >= 0 && table.loop < table.rows.length ? table.loop : 0;
}

function readSpeedTable(state: SpeedState, table: Table, position: number): SpeedState {
	const speed = table.rows[position] ?? 0;
	return {
		speed: speed > 0 ? speed : state.speed,
		tableId: table.id,
		tablePosition: nextTablePosition(position, table)
	};
}

function advanceSpeed(
	state: SpeedState,
	patterns: Pattern[],
	row: number,
	tables: Table[]
): SpeedState {
	const command = speedCommandAt(patterns, row);
	const usableTable = (id: number) =>
		tables.find((table) => table.id === id && table.rows.length);

	if (command?.tableIndex !== undefined && command.tableIndex >= 0) {
		const table = usableTable(command.tableIndex);
		if (!table) return { speed: state.speed, tableId: -1, tablePosition: 0 };
		const first = table.rows.findIndex((value) => value > 0);
		return readSpeedTable(state, table, Math.max(0, first));
	}
	if (command && command.parameter > 0) {
		return { speed: command.parameter, tableId: -1, tablePosition: 0 };
	}
	const table = state.tableId >= 0 ? usableTable(state.tableId) : undefined;
	return table ? readSpeedTable(state, table, state.tablePosition) : state;
}

/** Ticks and seconds for every row of the first pass through an order. Built once per edit. */
export class SongTimeline {
	private readonly rows: TimelineMoment[] = [];
	private readonly firstRowOfOrder: number[] = [];
	private readonly entryRowOfOrder: number[] = [];

	constructor(input: SongTimelineInput) {
		const clock = createTempoRowClock(input.tempo, input.interruptFrequency);
		const byId = input.patternsBySong.map(
			(patterns) => new Map(patterns.map((pattern) => [pattern.id, pattern]))
		);
		let state: SpeedState = { speed: input.initialSpeed, tableId: -1, tablePosition: 0 };
		let { ticks, seconds } = START;
		let entryRow = 0;

		input.patternOrder.forEach((patternId) => {
			this.firstRowOfOrder.push(this.rows.length);
			const patterns = byId.flatMap((songPatterns) => songPatterns.get(patternId) ?? []);
			const pass = PatternPass.enter(patterns, entryRow);
			this.entryRowOfOrder.push(pass.firstRow);
			entryRow = pass.nextEntryRow;
			for (let row = pass.firstRow; row <= pass.lastRow; row++) {
				state = advanceSpeed(state, patterns, row, input.tables);
				ticks += state.speed;
				seconds += clock.secondsForSpeed(state.speed);
				this.rows.push({ ticks, seconds });
			}
		});
	}

	get total(): TimelineMoment {
		return this.rows.at(-1) ?? START;
	}

	/** The moment when a row ends. */
	endOf(orderIndex: number, row: number): TimelineMoment {
		const first = this.firstRowOfOrder[orderIndex];
		if (first === undefined) return START;
		const end = this.firstRowOfOrder[orderIndex + 1] ?? this.rows.length;
		const played = Math.max(0, row - this.entryRowOfOrder[orderIndex]);
		return this.rows[Math.min(first + played, end - 1)] ?? START;
	}
}
