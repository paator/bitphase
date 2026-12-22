import { Effect, EffectType, Pattern, type SongSequence } from '../../models/song';
import { readLastSpeedCommandOnRow } from '../../services/audio/playback-speed';
import { HistoryClone } from '../../services/history/history-clone';
import {
	SequenceClock,
	combineSequenceLoops,
	type SequenceMoment
} from '../../services/playback/sequence-clock';
import {
	MAX_CHANNEL_EFFECT_COLUMNS,
	syncSharedEffectColumnLayout
} from '../base/channel-effect-columns';
import { AY_CHIP_SCHEMA } from './schema';

const MAX_SHARED_PATTERNS = 100;
const MAX_PATTERN_ROWS = 256;

export interface TurboSoundLane {
	patterns: Pattern[];
	sequence: SongSequence;
}

export interface JoinedTurboSoundOrder {
	sequence: SongSequence;
	patterns: Pattern[][];
}

interface SharedRow {
	speed: number;
	cells: SequenceMoment[];
}

interface PatternSpan {
	rows: SharedRow[];
	color?: string;
}

function writeSpeedCommand(pattern: Pattern, rowIndex: number, speed: number): void {
	if (readLastSpeedCommandOnRow(pattern.channels, rowIndex)?.parameter === speed) return;
	const channels = pattern.channels.filter((channel) => channel.rows[rowIndex]);
	for (const channel of channels) {
		const row = channel.rows[rowIndex];
		row.effects = row.effects.map((effect) =>
			effect?.effect === EffectType.Speed ? null : effect
		);
	}
	const channel =
		channels.findLast(({ rows }) => rows[rowIndex].effects.some((effect) => !effect)) ??
		channels.findLast(({ rows }) => rows[rowIndex].effects.length < MAX_CHANNEL_EFFECT_COLUMNS);
	if (!channel) return;
	const { effects } = channel.rows[rowIndex];
	const freeSlot = effects.findIndex((effect) => !effect);
	effects[freeSlot < 0 ? effects.length : freeSlot] = new Effect(EffectType.Speed, 0, speed);
	channel.effectColumnCount = Math.max(channel.effectColumnCount, effects.length);
}

export function sharedSpeedAt(
	patterns: readonly (Pattern | undefined)[],
	row: number
): number | undefined {
	return patterns
		.map((pattern) => readLastSpeedCommandOnRow(pattern?.channels, row))
		.findLast((command) => command)?.parameter;
}

function patternsById(songs: readonly (readonly Pattern[])[], id: number): (Pattern | undefined)[] {
	return songs.map((patterns) => patterns.find((pattern) => pattern.id === id));
}

function redundantSpeedRows(
	songs: readonly (readonly Pattern[])[],
	{ patternOrder, loopPointId, initialSpeed }: SongSequence
): Set<string> {
	const redundant = new Set<string>();
	const required = new Set<string>();
	let current = initialSpeed;
	for (const id of [...patternOrder, ...patternOrder.slice(loopPointId)]) {
		const patterns = patternsById(songs, id);
		for (let row = 0; row < (patterns[0]?.length ?? 0); row++) {
			const speed = sharedSpeedAt(patterns, row);
			if (!speed) continue;
			(speed === current ? redundant : required).add(`${id}:${row}`);
			current = speed;
		}
	}
	for (const key of required) redundant.delete(key);
	return redundant;
}

export function copySharedSpeedCommands(songs: readonly Pattern[][], sequence: SongSequence): void {
	const redundant = redundantSpeedRows(songs, sequence);
	for (const { id } of songs[0]) {
		const patterns = patternsById(songs, id).filter((pattern) => pattern !== undefined);
		if (patterns.length < 2) continue;
		const length = Math.min(...patterns.map((pattern) => pattern.length));
		for (let row = 0; row < length; row++) {
			const speed = sharedSpeedAt(patterns, row);
			if (!speed) continue;
			for (const pattern of patterns) {
				const hasOwnSpeed = readLastSpeedCommandOnRow(pattern.channels, row) !== null;
				if (hasOwnSpeed || !redundant.has(`${id}:${row}`)) {
					writeSpeedCommand(pattern, row, speed);
				}
			}
		}
	}
	songs.forEach(syncSharedEffectColumnLayout);
}

function isRowStart(cell: SequenceMoment): boolean {
	return cell.elapsedTicks === 0;
}

function collectSharedSpans(
	lanes: readonly TurboSoundLane[]
): { spans: PatternSpan[]; loopPointId: number } | null {
	const clocks = lanes.map(({ patterns, sequence }) => new SequenceClock(patterns, sequence));
	const loop = combineSequenceLoops(clocks);
	if (!loop.exact) return null;

	const spans: PatternSpan[] = [];
	let loopPointId = 0;
	const endTick = loop.startTick + loop.ticks;
	for (let tick = 0; tick < endTick; ) {
		const cells = clocks.flatMap((clock) => clock.rowAt(tick) ?? []);
		if (cells.length !== lanes.length) return null;
		const nextTick = Math.min(
			endTick,
			tick < loop.startTick ? loop.startTick : endTick,
			...cells.map((cell) => tick + cell.speed - cell.elapsedTicks)
		);
		const startsLoop = tick === loop.startTick;
		if (startsLoop) loopPointId = spans.length;
		if (startsLoop || cells.some((cell) => cell.row === 0 && isRowStart(cell))) {
			const [leader] = cells;
			spans.push({
				rows: [],
				color:
					leader.row === 0 && isRowStart(leader)
						? lanes[0].sequence.patternOrderColors[leader.orderIndex]
						: undefined
			});
		}
		spans[spans.length - 1].rows.push({ speed: nextTick - tick, cells });
		tick = nextTick;
	}
	return { spans, loopPointId };
}

function keepsRowGrid({ speed, cells }: SharedRow): boolean {
	return cells.every((cell) => isRowStart(cell) && cell.speed === speed);
}

function buildPattern(id: number, rows: readonly SharedRow[], lane: number): Pattern {
	const pattern = new Pattern(id, rows.length, AY_CHIP_SCHEMA);
	for (const [rowIndex, { cells }] of rows.entries()) {
		const cell = cells[lane];
		if (!isRowStart(cell)) continue;
		pattern.patternRows[rowIndex] = HistoryClone.patternRow(cell.pattern.patternRows[cell.row]);
		for (const [index, channel] of pattern.channels.entries()) {
			const source = cell.pattern.channels[index];
			channel.effectColumnCount = Math.max(
				channel.effectColumnCount,
				source.effectColumnCount
			);
			channel.rows[rowIndex] = HistoryClone.row(source.rows[cell.row]);
		}
	}
	return pattern;
}

function replaceSpeedCommands(patterns: readonly Pattern[], rows: readonly SharedRow[]): void {
	for (const { channels } of patterns) {
		for (const row of channels.flatMap((channel) => channel.rows)) {
			row.effects = row.effects.map((effect) =>
				effect?.effect === EffectType.Speed ? null : effect
			);
		}
	}
	for (const [rowIndex, { speed }] of rows.entries()) {
		if (speed !== rows[rowIndex - 1]?.speed) writeSpeedCommand(patterns[0], rowIndex, speed);
	}
}

function spanKey({ rows }: PatternSpan): string {
	return rows
		.map(({ speed, cells }) =>
			[
				speed,
				...cells.map((cell) => `${cell.pattern.id}.${cell.row}.${cell.elapsedTicks}`)
			].join(':')
		)
		.join('|');
}

function alreadyShareOrder([first, ...others]: readonly TurboSoundLane[]): boolean {
	const lengthOf = ({ patterns }: TurboSoundLane, id: number) =>
		patterns.find((pattern) => pattern.id === id)?.length;
	const { patternOrder, loopPointId } = first.sequence;
	return others.every(
		(lane) =>
			lane.sequence.loopPointId === loopPointId &&
			lane.sequence.patternOrder.length === patternOrder.length &&
			patternOrder.every(
				(id, index) =>
					id === lane.sequence.patternOrder[index] &&
					lengthOf(first, id) === lengthOf(lane, id)
			)
	);
}

export function joinTurboSoundOrders(
	lanes: readonly TurboSoundLane[]
): JoinedTurboSoundOrder | null {
	const shared = collectSharedSpans(lanes);
	if (!shared) return null;
	const { spans, loopPointId } = shared;
	const sameGrid = spans.every(({ rows }) => rows.every(keepsRowGrid));
	if (sameGrid && alreadyShareOrder(lanes)) {
		return { sequence: lanes[0].sequence, patterns: lanes.map((lane) => lane.patterns) };
	}

	const ids = new Map<string, number>();
	const patterns: Pattern[][] = lanes.map(() => []);
	const patternOrderColors: Record<number, string> = {};
	const patternOrder: number[] = [];
	for (const [orderIndex, span] of spans.entries()) {
		if (span.rows.length > MAX_PATTERN_ROWS) return null;
		if (span.color) patternOrderColors[orderIndex] = span.color;
		const key = spanKey(span);
		let id = ids.get(key);
		if (id === undefined) {
			id = ids.size;
			ids.set(key, id);
			const joined = lanes.map((_, lane) => buildPattern(ids.size - 1, span.rows, lane));
			if (!sameGrid) replaceSpeedCommands(joined, span.rows);
			joined.forEach((pattern, lane) => patterns[lane].push(pattern));
		}
		patternOrder.push(id);
	}
	if (ids.size > MAX_SHARED_PATTERNS) return null;
	patterns.forEach(syncSharedEffectColumnLayout);
	const { initialSpeed } = lanes[0].sequence;
	return { sequence: { patternOrder, loopPointId, initialSpeed, patternOrderColors }, patterns };
}
