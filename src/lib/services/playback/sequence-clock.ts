import type { Pattern, SongSequence } from '../../models/song';
import { readLastSpeedCommandOnRow } from '../audio/playback-speed';

const MAX_COMBINED_LOOP_FACTOR = 4;

export interface SequencePosition {
	orderIndex: number;
	row: number;
}

export interface SequenceRow extends SequencePosition {
	pattern: Pattern;
	speed: number;
	startTick: number;
}

export interface SequenceMoment extends SequenceRow {
	elapsedTicks: number;
}

export interface SequenceLoop {
	startTick: number;
	ticks: number;
	exact: boolean;
}

interface SequencePass {
	rows: SequenceRow[];
	endTick: number;
	endSpeed: number;
}

export class SequenceClock {
	readonly firstPassTicks: number;
	readonly loopStartTick: number;
	readonly loopTicks: number;
	private readonly firstPass: SequencePass;
	private readonly loopPass: SequencePass;
	private readonly patternsById: Map<number, Pattern>;

	constructor(
		patterns: readonly Pattern[],
		private readonly sequence: Pick<
			SongSequence,
			'patternOrder' | 'loopPointId' | 'initialSpeed'
		>
	) {
		this.patternsById = new Map(patterns.map((pattern) => [pattern.id, pattern]));
		const { loopPointId, initialSpeed } = sequence;
		this.firstPass = this.walk(0, initialSpeed, 0);
		this.loopPass = this.walk(loopPointId, this.firstPass.endSpeed, this.firstPass.endTick);
		this.firstPassTicks = this.firstPass.endTick;
		this.loopTicks = this.loopPass.endTick - this.firstPassTicks;

		const firstLoopRows = this.firstPass.rows.filter(
			({ orderIndex }) => orderIndex >= loopPointId
		);
		const repeats = firstLoopRows.every(
			({ speed }, index) => speed === this.loopPass.rows[index]?.speed
		);
		this.loopStartTick = repeats ? this.firstPassTicks - this.loopTicks : this.firstPassTicks;
	}

	tickAt(orderIndex: number, row: number): number {
		const rows = this.firstPass.rows.filter((entry) => entry.orderIndex === orderIndex);
		return rows[Math.min(row, rows.length - 1)]?.startTick ?? 0;
	}

	patternTicks(orderIndex: number): number {
		return this.firstPass.rows.reduce(
			(ticks, entry) => (entry.orderIndex === orderIndex ? ticks + entry.speed : ticks),
			0
		);
	}

	rowAt(tick: number): SequenceMoment | undefined {
		const looping = tick >= this.firstPassTicks && this.loopTicks > 0;
		const passTick = looping
			? this.firstPassTicks + ((tick - this.firstPassTicks) % this.loopTicks)
			: tick;
		const { rows } = looping ? this.loopPass : this.firstPass;
		const row = SequenceClock.findRow(rows, passTick);
		return row && { ...row, elapsedTicks: passTick - row.startTick };
	}

	private walk(fromOrderIndex: number, initialSpeed: number, initialTick: number): SequencePass {
		const rows: SequenceRow[] = [];
		let speed = initialSpeed;
		let startTick = initialTick;
		const { patternOrder } = this.sequence;
		for (let orderIndex = fromOrderIndex; orderIndex < patternOrder.length; orderIndex++) {
			const pattern = this.patternsById.get(patternOrder[orderIndex]);
			if (!pattern) continue;
			for (let row = 0; row < pattern.length; row++) {
				const command = readLastSpeedCommandOnRow(pattern.channels, row);
				if (command && command.parameter > 0) speed = command.parameter;
				rows.push({ orderIndex, row, pattern, speed, startTick });
				startTick += speed;
			}
		}
		return { rows, endTick: startTick, endSpeed: speed };
	}

	private static findRow(rows: readonly SequenceRow[], tick: number): SequenceRow | undefined {
		let low = 0;
		let high = rows.length - 1;
		while (low < high) {
			const middle = Math.ceil((low + high) / 2);
			if (rows[middle].startTick <= tick) low = middle;
			else high = middle - 1;
		}
		return rows[low];
	}
}

function greatestCommonDivisor(left: number, right: number): number {
	return right === 0 ? left : greatestCommonDivisor(right, left % right);
}

export function combineSequenceLoops(clocks: readonly SequenceClock[]): SequenceLoop {
	const startTick = Math.max(...clocks.map((clock) => clock.loopStartTick));
	const loops = clocks.map((clock) => Math.max(1, clock.loopTicks));
	const longest = Math.max(...loops);
	const combined = loops.reduce(
		(left, right) => (left / greatestCommonDivisor(left, right)) * right
	);
	const exact = combined <= longest * MAX_COMBINED_LOOP_FACTOR;
	return { startTick, ticks: exact ? combined : longest, exact };
}

export function alignSequencePosition(
	origin: SequenceClock,
	target: SequenceClock,
	{ orderIndex, row }: SequencePosition
): SequencePosition {
	const aligned = target.rowAt(origin.tickAt(orderIndex, row));
	return { orderIndex: aligned?.orderIndex ?? 0, row: aligned?.row ?? 0 };
}
