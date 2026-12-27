import { describe, expect, it } from 'vitest';
import { AY_CHIP_SCHEMA } from '@/lib/chips/ay/schema';
import { Table } from '@/lib/models/project';
import { Effect, Pattern } from '@/lib/models/song';
import { SongTimeline, type SongTimelineInput } from '@/lib/services/playback/song-timeline';

const SPEED = 'S'.charCodeAt(0);

function timeline(overrides: Partial<SongTimelineInput> = {}): SongTimeline {
	return new SongTimeline({
		patternsBySong: [[new Pattern(0, 4, AY_CHIP_SCHEMA), new Pattern(1, 2, AY_CHIP_SCHEMA)]],
		patternOrder: [0, 1, 0],
		tables: [],
		initialSpeed: 5,
		interruptFrequency: 50,
		tempo: 0,
		...overrides
	});
}

describe('SongTimeline', () => {
	it('adds up ticks and seconds over the order', () => {
		const song = timeline();

		expect(song.total).toMatchObject({ ticks: 50, seconds: expect.closeTo(1) });
		expect(song.endOf(0, 0)).toMatchObject({ ticks: 5 });
		expect(song.endOf(1, 0)).toMatchObject({ ticks: 25 });
		expect(song.endOf(1, 99)).toMatchObject({ ticks: 30 });
	});

	it('follows speed commands of any song that shares the order', () => {
		const first = new Pattern(0, 4, AY_CHIP_SCHEMA);
		const second = new Pattern(0, 4, AY_CHIP_SCHEMA);
		second.channels[2].rows[2].effects[0] = new Effect(SPEED, 0, 3);

		const song = timeline({ patternsBySong: [[first], [second]], patternOrder: [0] });

		expect(song.total.ticks).toBe(5 + 5 + 3 + 3);
	});

	it('steps through a speed table and its loop', () => {
		const pattern = new Pattern(0, 5, AY_CHIP_SCHEMA);
		pattern.channels[0].rows[1].effects[0] = new Effect(SPEED, 0, 0, 2);

		const song = timeline({
			patternsBySong: [[pattern]],
			patternOrder: [0],
			tables: [new Table(2, [6, 3, 4], 1)]
		});

		expect(song.total.ticks).toBe(5 + 6 + 3 + 4 + 3);
	});

	it('copes with an empty song and a missing pattern', () => {
		const empty = timeline({ patternsBySong: [], patternOrder: [] });
		expect(empty.total.seconds).toBe(0);
		expect(empty.endOf(0, 0).seconds).toBe(0);

		expect(timeline({ patternOrder: [7, 1] }).endOf(1, 0).ticks).toBe(5);
	});
});
