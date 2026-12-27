// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { getChipByType } from '@/lib/chips/registry';
import { Project } from '@/lib/models/project';
import { Instrument, Note, NoteName, Pattern, Song } from '@/lib/models/song';
import { MixerWorkletHarness } from '../helpers/mixer-worklet-harness';

const ROWS = 16;
const SPEED = 3;
const LATE = 400;
const ORDER = [0, 1, 2];

/** Every pattern sets its own instrument on row 0 and nothing else */
function makeProject(chipTypes: string[]): Project {
	const songs = chipTypes.map((chipType) => {
		const schema = getChipByType(chipType)!.schema;
		const song = new Song(schema);
		song.chipType = chipType;
		song.patterns = ORDER.map((id) => {
			const pattern = new Pattern(id, ROWS, schema);
			const cell = pattern.channels[0].rows[0];
			cell.note = new Note(NoteName.C, 4);
			cell.instrument = id + 1;
			return pattern;
		});
		return song;
	});
	const instruments = [...new Set(chipTypes)].flatMap((chipType) =>
		ORDER.map((id) => new Instrument(`0${id + 1}`, `Instrument ${id + 1}`, chipType))
	);
	return new Project('Shared order', '', songs, 0, ORDER, [], {}, instruments, SPEED);
}

function expectNoLostRows(harness: MixerWorkletHarness, chipCount: number, startOrder = 0) {
	for (let chip = 0; chip < chipCount; chip++) {
		const ticks = harness.played.filter((tick) => tick.chipIndex === chip);
		expect(ticks.length).toBeGreaterThan(ROWS * SPEED * 2);
		ticks.forEach(({ orderIndex, row, tick, instrument }, index) => {
			const expectedOrder = (startOrder + Math.floor(index / (ROWS * SPEED))) % ORDER.length;
			expect({ chip, orderIndex, row, tick, instrument }).toEqual({
				chip,
				orderIndex: expectedOrder,
				row: Math.floor(index / SPEED) % ROWS,
				tick: index % SPEED,
				instrument: expectedOrder
			});
		});
	}
}

describe('playback of several chips that share one order', () => {
	const setups = ['ay opll', 'opll ay', 'ay ay ay', 'ay nes', 'ay saa'];

	it.each(setups)('starts every chip on the first row (%s)', async (chips) => {
		const types = chips.split(' ');
		const harness = await MixerWorkletHarness.create(
			makeProject(types),
			types.map((_, index) => 1 + index * 4),
			false
		);
		harness.play(types.map(() => ({ orderIndex: 1, row: 0, speed: SPEED })));
		harness.run(1500);
		expectNoLostRows(harness, types.length, 1);
	});

	it.each(setups)('waits for a pattern that arrives late (%s)', async (chips) => {
		const types = chips.split(' ');
		const harness = await MixerWorkletHarness.create(
			makeProject(types),
			types.map(() => 1),
			false
		);
		harness.play(types.map(() => ({ orderIndex: 0, row: 0, speed: SPEED })));
		harness.run(20);
		harness.setReplyDelay(types.length - 1, LATE);
		harness.run(3000);
		expectNoLostRows(harness, types.length);
	});

	it('waits for a chip whose start message comes a few blocks later', async () => {
		const harness = await MixerWorkletHarness.create(makeProject(['ay', 'ay']), [1, 1], false);
		const start = { type: 'play_from_row', patternOrderIndex: 1, row: 0, speed: SPEED };
		harness.send(0, start);
		harness.run(4);
		harness.send(1, start);
		harness.run(1500);
		expectNoLostRows(harness, 2, 1);
	});
});
