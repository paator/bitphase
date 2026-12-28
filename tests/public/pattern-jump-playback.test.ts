// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { AY_CHIP_SCHEMA } from '@/lib/chips/ay/schema';
import { renderOfflineSharedTimeline } from '@/lib/chips/base/offline-shared-timeline-render';
import { Project } from '@/lib/models/project';
import { Effect, EffectType, Pattern, Song } from '@/lib/models/song';
import { findLastSpeedCommand } from '@/lib/services/audio/playback-speed';
import { buildSongCarryOptions } from '@/lib/services/audio/song-transport';
import {
	captureSharedAyRegisterFrames,
	type PsgExportModules
} from '@/lib/services/file/ay/psg-export';
import { SongTimeline as SongDuration } from '@/lib/services/playback/song-timeline';
import { MixerWorkletHarness } from '../helpers/mixer-worklet-harness';
import SongTimeline from '../../public/tracker/song-timeline.js';
import AyumiState from '../../public/ay/ayumi-state.js';
import AYAudioDriver from '../../public/ay/ay-audio-driver.js';
import AYChipRegisterState from '../../public/ay/ay-chip-register-state.js';
import TrackerPatternProcessor from '../../public/tracker/tracker-pattern-processor.js';
import VirtualChannelMixer from '../../public/ay/virtual-channel-mixer.js';

const modules = {
	AyumiState,
	AYAudioDriver,
	AYChipRegisterState,
	TrackerPatternProcessor,
	VirtualChannelMixer
} as unknown as PsgExportModules;

const SPEED = 3;

type Jump = { song?: number; pattern: number; row: number; target: number };

function makeProject(lengths: number[], jumps: Jump[], loopPointId = 0, songCount = 1): Project {
	const songs = Array.from({ length: songCount }, () => {
		const song = new Song(AY_CHIP_SCHEMA);
		song.chipType = 'ay';
		song.patterns = lengths.map((length, id) => new Pattern(id, length, AY_CHIP_SCHEMA));
		return song;
	});
	for (const { song = 0, pattern, row, target } of jumps) {
		songs[song].patterns[pattern].channels[1].rows[row].effects = [
			new Effect(EffectType.PatternJump, 0, target)
		];
	}
	return new Project(
		'jump',
		'',
		songs,
		loopPointId,
		lengths.map((_, id) => id),
		[],
		{},
		[],
		SPEED
	);
}

function rows(orderIndex: number, first: number, last: number): string[] {
	return Array.from({ length: last - first + 1 }, (_, index) => `${orderIndex}:${first + index}`);
}

async function playedRows(project: Project, count: number, chip = 0, delay = 1) {
	const harness = await MixerWorkletHarness.create(
		project,
		project.songs.map(() => delay),
		false
	);
	harness.play(project.songs.map(() => ({ orderIndex: 0, row: 0, speed: SPEED })));
	harness.run(count * SPEED * 9);
	return harness.played
		.filter(({ chipIndex, tick }) => chipIndex === chip && tick === 0)
		.map(({ orderIndex, row }) => `${orderIndex}:${row}`)
		.slice(0, count);
}

describe('pattern jump', () => {
	const jumping = () =>
		makeProject(
			[32, 16, 8],
			[
				{ pattern: 0, row: 4, target: 10 },
				{ pattern: 2, row: 5, target: 2 }
			]
		);
	const firstPass = [...rows(0, 0, 4), ...rows(1, 10, 15), ...rows(2, 0, 5)];
	const loop = [...rows(0, 2, 4), ...rows(1, 10, 15), ...rows(2, 0, 5)];

	it.each([1, 40])(
		'plays the next pattern from the given row (reply delay %i)',
		async (delay) => {
			const expected = [...firstPass, ...loop, ...loop];
			expect(await playedRows(jumping(), expected.length, 0, delay)).toEqual(expected);
		}
	);

	it('starts from the last row when the next pattern is shorter', async () => {
		const project = makeProject([8, 4], [{ pattern: 0, row: 1, target: 0x20 }]);
		const expected = [...rows(0, 0, 1), '1:3', ...rows(0, 0, 1)];
		expect(await playedRows(project, expected.length)).toEqual(expected);
		const [{ rowStarts }] = await captureSharedAyRegisterFrames(project, [0], { modules });
		expect(rowStarts).toHaveLength(3);
	});

	it.each([0, 1])('moves every chip when chip %i jumps', async (song) => {
		const project = makeProject([16, 8], [{ song, pattern: 0, row: 3, target: 5 }], 0, 2);
		const expected = [...rows(0, 0, 3), ...rows(1, 5, 7), ...rows(0, 0, 3)];
		expect(await playedRows(project, expected.length, 0)).toEqual(expected);
		expect(await playedRows(project, expected.length, 1)).toEqual(expected);
	});

	it('uses the jump of the first chip when two chips jump on one row', async () => {
		const project = makeProject(
			[8, 8],
			[
				{ song: 0, pattern: 0, row: 1, target: 6 },
				{ song: 1, pattern: 0, row: 1, target: 3 }
			],
			0,
			2
		);
		const expected = [...rows(0, 0, 1), ...rows(1, 6, 7)];
		expect(await playedRows(project, expected.length)).toEqual(expected);
	});

	it('jumps from the envelope effect column', async () => {
		const project = makeProject([8, 8], []);
		project.songs[0].patterns[0].patternRows[2].envelopeEffect = new Effect(
			EffectType.PatternJump,
			0,
			7
		);
		expect(await playedRows(project, 5)).toEqual([...rows(0, 0, 2), '1:7', '0:0']);
	});

	it('exports one pass and loops to the row the last jump names', async () => {
		const [capture] = await captureSharedAyRegisterFrames(jumping(), [0], { modules });
		expect(capture.frames).toHaveLength(firstPass.length * SPEED);
		expect(capture.loopFrame).toBe(2 * SPEED);
		expect(capture.songEnded).toBe(false);
	});

	it('exports until the song repeats when the first pass skips the loop row', async () => {
		const project = makeProject(
			[8, 4],
			[
				{ pattern: 0, row: 1, target: 0 },
				{ pattern: 1, row: 3, target: 6 }
			]
		);
		const [capture] = await captureSharedAyRegisterFrames(project, [0], { modules });
		const played = [...rows(0, 0, 1), ...rows(1, 0, 3), ...rows(0, 6, 7), ...rows(1, 0, 3)];
		expect(capture.loopFrame).toBe(2 * SPEED);
		expect(capture.frames.length).toBe((played.length - 4) * SPEED);
	});

	it('counts a pass that ends in a jump as a WAV loop', async () => {
		const timeline = new SongTimeline();
		timeline.setPatternOrder([0]);
		timeline.setIntFrequency(1, 1);
		timeline.setSpeed(1);
		timeline.tickAccumulator = 1;
		const lane = {
			songIndex: 0,
			audioSlotKind: 'ayumi',
			separateChannels: false,
			getLeaderPatternRowCount: () => 100,
			runSharedPlaybackQuantum() {
				if (timeline.currentRow === 4) timeline.notePatternJump(4, 2);
			},
			onPatternOrderAdvanced() {},
			captureSample: () => ({ left: 0, right: 0 }),
			release() {}
		};
		const [[left]] = await renderOfflineSharedTimeline({
			lanes: [lane],
			timeline,
			sampleRate: 1,
			loopCount: 2,
			totalRows: 100
		});
		expect(left.length).toBeLessThanOrEqual(5 + 3);
		expect(left.length).toBeGreaterThanOrEqual(5 + 3 - 1);
	});

	it('times the rows that play', () => {
		const project = jumping();
		const { patterns } = project.songs[0];
		const duration = new SongDuration({
			patternsBySong: [patterns],
			patternOrder: project.patternOrder,
			tables: [],
			initialSpeed: SPEED,
			interruptFrequency: 50,
			tempo: 0
		});
		expect(duration.total.ticks).toBe(firstPass.length * SPEED);
		expect(duration.endOf(1, 10).ticks).toBe(6 * SPEED);
		expect(duration.endOf(1, 0).ticks).toBe(6 * SPEED);
	});

	it('ignores commands on skipped rows when playback starts later', () => {
		const project = jumping();
		const { patterns } = project.songs[0];
		patterns[0].channels[0].rows[3].effects = [new Effect(EffectType.Speed, 0, 5)];
		patterns[0].channels[0].rows[20].effects = [new Effect(EffectType.Speed, 0, 9)];
		patterns[0].channels[0].rows[2].volume = 7;
		patterns[1].channels[0].rows[4].volume = 12;
		expect(findLastSpeedCommand([patterns], project.patternOrder, 2, 0)?.speed).toBe(5);

		const { carry } = buildSongCarryOptions({
			chips: [
				{
					schema: AY_CHIP_SCHEMA,
					virtualChannelMap: {},
					patternById: (id) => patterns.find((pattern) => pattern.id === id)
				}
			],
			patternsBySong: [patterns],
			patternOrder: project.patternOrder,
			tables: [],
			orderIndex: 2,
			startRow: 0,
			focusChipIndex: 0
		});
		expect(carry?.channelFields?.[0].volume).toBe(7);
		expect(carry?.speed).toBe(5);
	});
});
