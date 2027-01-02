import { beforeEach, describe, expect, it, vi } from 'vitest';
import TrackerPatternProcessor from '../../public/tracker/tracker-pattern-processor.js';
import AYAudioDriver from '../../public/ay/ay-audio-driver.js';
import AyumiState from '../../public/ay/ayumi-state.js';
import EffectAlgorithms from '../../public/tracker/effect-algorithms.js';
import { getEffectTableSlot } from '../../public/tracker/tracker-effect-tables.js';
import { PatternEffectHandling } from '@/lib/services/pattern/editing/pattern-effect-handling';

const TUNING_TABLE = Array.from({ length: 96 }, (_, note) => 4000 - note);
const SINE_16C = [
	-10, -11, -2, 8, 12, 5, -7, -12, -7, 5, 12, 8, -2, -11, -10, 0, 10, 11, 2, -8, -12, -5, 7, 12,
	7, -5, -12, -8, 2, 11, 10, 0
];

type State = InstanceType<typeof AyumiState>;

interface VibratoColumn {
	write(command: string, startsNote?: boolean): void;
	tick(): number;
}

function channelColumn(state: State, processor: TrackerPatternProcessor): VibratoColumn {
	return {
		write(command, startsNote = false) {
			const row = {
				note: startsNote ? { name: 2, octave: 4 } : { name: 0, octave: 0 },
				effects: [PatternEffectHandling.parseEffectFromString(command)]
			};
			processor._processNote(0, row);
			processor._processEffects(0, row);
		},
		tick() {
			processor.processVibrato();
			processor.processEffectTables();
			return state.channelVibratoSliding[0];
		}
	};
}

function envelopeColumn(state: State, driver: AYAudioDriver): VibratoColumn {
	return {
		write(command, startsNote = false) {
			if (startsNote) driver._resetAllEnvelopeEffects(state);
			const envelopeEffect = PatternEffectHandling.parseEffectFromString(command);
			driver._processEnvelopeEffects(state, 0, {}, { envelopeEffect });
		},
		tick() {
			driver.processEnvelopeVibrato(state);
			driver.processEnvelopeEffectTable(state);
			return state.envelopeVibratoSliding;
		}
	};
}

describe.each(['channel', 'envelope'])('sine vibrato in the %s column', (columnName) => {
	let state: State;
	let column: VibratoColumn;

	const ticks = (count: number) => Array.from({ length: count }, () => column.tick());

	beforeEach(() => {
		state = new AyumiState();
		state.setTuningTable(TUNING_TABLE);
		const driver = new AYAudioDriver();
		const processor = new TrackerPatternProcessor(state, driver, { postMessage: vi.fn() });
		column =
			columnName === 'channel'
				? channelColumn(state, processor)
				: envelopeColumn(state, driver);
	});

	it('repeats five waves in 32 ticks at speed 6, raising the pitch first', () => {
		column.write('W16C', true);
		expect(ticks(64)).toEqual([...SINE_16C, ...SINE_16C]);
	});

	it.each([
		['W10C', 4],
		['W1CC', 16],
		['W1FC', 64],
		['W2CC', 32]
	])('takes a whole wave for %s in %i ticks', (command, length) => {
		column.write(command, true);
		const wave = ticks(length * 2);
		expect(wave.slice(0, length)).toEqual(wave.slice(length));
		expect(Math.min(...wave)).toBe(-12);
		expect(Math.max(...wave)).toBe(12);
	});

	it.each(['W16C', 'W96C', 'V13C', 'V93C'])(
		'carries the wave on when a held note repeats %s',
		(command) => {
			column.write(command, true);
			const single = ticks(30);
			column.write(command, true);
			const repeated = Array.from({ length: 6 }, () => {
				column.write(command);
				return ticks(5);
			}).flat();
			expect(repeated).toEqual(single);
		}
	);

	it('changes speed and depth from the same place in the wave', () => {
		column.write('W1CF', true);
		expect(ticks(4).at(-1)).toBe(-15);
		column.write('W1F8');
		expect(column.tick()).toBe(-8);
	});

	it('keeps V at its peak when its speed changes there', () => {
		column.write('V14C', true);
		expect(ticks(4).at(-1)).toBe(12);
		column.write('V18C');
		expect(ticks(7)).toEqual([11, 9, 8, 6, 5, 3, 2]);
	});

	it('starts again with a new note', () => {
		column.write('W16C', true);
		ticks(7);
		column.write('W16C', true);
		expect(ticks(32)).toEqual(SINE_16C);
	});

	it('stops at depth 0 and starts again after it', () => {
		column.write('W16C', true);
		ticks(7);
		column.write('W000');
		expect(
			columnName === 'channel' ? state.channelVibratoSliding[0] : state.envelopeVibratoSliding
		).toBe(0);
		expect(ticks(5)).toEqual([0, 0, 0, 0, 0]);
		column.write('W16C');
		expect(ticks(32)).toEqual(SINE_16C);
	});

	it('takes over from V, and V from it', () => {
		column.write('V12C', true);
		const triangle = ticks(8);
		column.write('W16C');
		expect(ticks(32)).toEqual(SINE_16C);
		column.write('V12C');
		expect(ticks(8)).toEqual(triangle);
	});

	it('reads speed and depth from a table without leaving the wave', () => {
		state.setTables([{ id: 0, rows: [0xcf, 0xc8], loop: 0 }]);
		column.write('W4T1', true);
		expect(ticks(16).filter((_, tick) => tick % 4 === 3)).toHaveLength(4);
		expect(
			columnName === 'channel' ? state.channelVibratoSpeed[0] : state.envelopeVibratoSpeed
		).toBe(4);
	});
});

it('ends the table of the other vibrato', () => {
	const state = new AyumiState();
	state.setTables([{ id: 0, rows: [0x44], loop: 0 }]);
	const processor = new TrackerPatternProcessor(state, new AYAudioDriver(), {
		postMessage: vi.fn()
	});
	const column = channelColumn(state, processor);
	column.write('V1T1', true);
	column.write('W16C');
	expect(
		getEffectTableSlot(state.channelEffectTableSlots, 0, EffectAlgorithms.VIBRATO)
	).toBeNull();
});

it('reads and writes W in the pattern editor', () => {
	const effect = { effect: 'W'.charCodeAt(0), delay: 1, parameter: 0x6c };
	expect(PatternEffectHandling.parseEffectFromString('W16C')).toEqual(effect);
	expect(PatternEffectHandling.formatEffectAsString(effect)).toBe('W16C');
});
