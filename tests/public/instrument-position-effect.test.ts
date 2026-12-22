import { describe, expect, it } from 'vitest';
import AyumiState from '../../public/ay/ayumi-state.js';
import AYAudioDriver from '../../public/ay/ay-audio-driver.js';
import AYChipRegisterState from '../../public/ay/ay-chip-register-state.js';
import NesState from '../../public/nes/nes-state.js';
import NesAudioDriver from '../../public/nes/nes-audio-driver.js';
import NesChipRegisterState from '../../public/nes/nes-chip-register-state.js';
import SaaState from '../../public/saa/saa-state.js';
import SaaAudioDriver from '../../public/saa/saa-audio-driver.js';
import SaaRegisterState from '../../public/saa/saa-register-state.js';
import TrackerPatternProcessor from '../../public/tracker/tracker-pattern-processor.js';

const chips = [
	{
		name: 'AY',
		createState: () => new AyumiState(1),
		Driver: AYAudioDriver,
		Registers: AYChipRegisterState
	},
	{
		name: 'NES',
		createState: () => new NesState(),
		Driver: NesAudioDriver,
		Registers: NesChipRegisterState
	},
	{
		name: 'SAA',
		createState: () => new SaaState(),
		Driver: SaaAudioDriver,
		Registers: SaaRegisterState
	}
];

const NO_NOTE = { name: 0, octave: 0 };
const C4 = { name: 2, octave: 4 };
const position = (parameter: number) => ({ effect: 4, delay: 0, parameter });
const noteDelay = (parameter: number) => ({ effect: 7, delay: 0, parameter });

function createProcessor({ createState, Driver, Registers }: (typeof chips)[number]) {
	const state = createState();
	state.instruments = [{ id: '01', macros: {} }];
	state.instrumentIdToIndex = new Map([[1, 0]]);
	state.channelInstruments[0] = 0;
	state.setTuningTable(Array.from({ length: 96 }, (_, index) => 1000 - index));
	const registers = new Registers(1);
	const processor = new TrackerPatternProcessor(state, new Driver(1), {
		postMessage: () => {}
	});
	const play = (row: object) => {
		const pattern = {
			length: 1,
			patternRows: [{}],
			channels: [{ rows: [{ note: NO_NOTE, instrument: 0, volume: 0, table: 0, ...row }] }]
		};
		processor.parsePatternRow(pattern, 0, registers);
	};
	return { state, processor, play };
}

describe.each(chips)('$name instrument position command', (chip) => {
	it.each([
		['with a note and an instrument', { note: C4, instrument: 1 }],
		['with a note', { note: C4 }],
		['with an instrument', { instrument: 1 }],
		['on its own', {}]
	])('starts the instrument from the given row %s', (_name, row) => {
		const { state, play } = createProcessor(chip);
		state.instrumentPositions[0] = 9;
		play({ ...row, effects: [position(5)] });
		expect(state.instrumentPositions[0]).toBe(5);
	});

	it('starts from the first row without the command', () => {
		const { state, play } = createProcessor(chip);
		state.instrumentPositions[0] = 9;
		play({ note: C4, instrument: 1, effects: [null] });
		expect(state.instrumentPositions[0]).toBe(0);
	});

	it('waits for a delayed note', () => {
		const { state, processor, play } = createProcessor(chip);
		state.instrumentPositions[0] = 9;
		play({ note: C4, instrument: 1, effects: [noteDelay(1), position(5)] });
		expect(state.instrumentPositions[0]).toBe(9);
		processor.tickNoteDelays();
		processor.tickNoteDelays();
		expect(state.instrumentPositions[0]).toBe(5);
	});
});
