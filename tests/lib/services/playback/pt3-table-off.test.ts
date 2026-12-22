import { describe, expect, it } from 'vitest';
import { AY_PT3_PATTERN_SCHEMA } from '@/lib/chips/ay/schema';
import { writeExplicitTableOff, writeHeldTablesForPt3 } from '@/lib/chips/ay/pt3-tables';
import { formatSymbol, parseSymbol } from '@/lib/chips/base/field-formatters';
import { encodePt3 } from '@/lib/services/file/modules/pt3-export';
import { PT3_MODE_SETTING } from '@/lib/chips/ay/song-settings';
import { captureSongRegisterFrames } from '@/lib/services/file/ay/psg-export';
import { convertVT2String } from '@/lib/services/file/modules/vt-converter';
import AyumiState from '../../../../public/ay/ayumi-state.js';
import AYAudioDriver from '../../../../public/ay/ay-audio-driver.js';
import AYChipRegisterState from '../../../../public/ay/ay-chip-register-state.js';
import TrackerPatternProcessor from '../../../../public/tracker/tracker-pattern-processor.js';
import VirtualChannelMixer from '../../../../public/ay/virtual-channel-mixer.js';

const modules = {
	AyumiState,
	AYAudioDriver,
	AYChipRegisterState,
	TrackerPatternProcessor,
	VirtualChannelMixer
};
const EMPTY = '--- .... ....';
const TABLE = AY_PT3_PATTERN_SCHEMA.fields.table!;

interface Cell {
	note?: boolean;
	shape?: number;
	table?: number;
}

function makeProject(cells: Cell[], pt3Mode: boolean) {
	const project = convertVT2String(
		[
			'[Module]',
			'VortexTrackerII=1',
			'Version=3.6',
			'Title=t',
			'Author=a',
			'NoteTable=1',
			'Speed=2',
			'PlayOrder=L0',
			'',
			'[Ornament1]',
			'L12',
			'',
			'[Sample1]',
			'TnE +000_ +00_ F_ L',
			'',
			'[Pattern0]',
			...cells.map(
				({ note }) => `....|..|${note ? 'C-4 1..F ....' : EMPTY}|${EMPTY}|${EMPTY}`
			),
			''
		].join('\n')
	);
	const song = project.songs[0]!;
	song.setSetting(PT3_MODE_SETTING, pt3Mode);
	const pattern = song.patterns[0]!;
	cells.forEach(({ shape = 0, table = 0 }, index) => {
		Object.assign(pattern.channels[0]!.rows[index]!, { envelopeShape: shape, table });
		if (shape > 0 && shape < 15) pattern.patternRows[index]!.envelopeValue = 0x100;
	});
	return { project, song, pattern };
}

type Made = ReturnType<typeof makeProject>;

async function tablePlaying({ project }: Made): Promise<boolean[]> {
	const { frames } = await captureSongRegisterFrames(project, 0, { modules });
	const tones = frames.map(({ registers }) => registers[0]! | (registers[1]! << 8));
	return tones.filter((_, tick) => tick % 2 === 0).map((tone) => tone !== tones[0]);
}

const cellsOf = ({ pattern }: Made, key: 'table' | 'envelopeShape') =>
	pattern.channels[0]!.rows.map((row) => row[key]);
const sequence = { patternOrder: [0], loopPointId: 0 };

describe('PT3 table column', () => {
	it('shows and accepts 0 as an empty cell', () => {
		expect(parseSymbol('0', 1, TABLE.allowZeroValue)).toBe(0);
		expect(formatSymbol(0, 1, TABLE.allowZeroValue)).toBe('.');
		expect(formatSymbol(-1, 1, TABLE.allowZeroValue)).toBe('.');
	});

	it.each([10, 15])('turns the table off next to envelope shape %i', async (shape) => {
		const cells = [{ note: true }, { table: 1 }, {}, { shape }, {}];
		expect(await tablePlaying(makeProject(cells, true))).toEqual([
			false,
			true,
			true,
			false,
			false
		]);
		expect(await tablePlaying(makeProject(cells, false))).toEqual([
			false,
			true,
			true,
			true,
			true
		]);
	});

	it('plays the same after PT3 export and import', async () => {
		const made = makeProject([{ note: true }, { table: 1 }, { shape: 15 }, {}], true);
		const { loadPT3File } = await import('@/lib/services/file/modules/vt-converter');
		const bytes = encodePt3(made.project);
		const project = await loadPT3File({ arrayBuffer: async () => bytes.buffer } as File);
		expect(await tablePlaying({ ...made, project })).toEqual(await tablePlaying(made));
	});

	it('starts mid-song with the table off', () => {
		const resolve = AY_PT3_PATTERN_SCHEMA.resolveChannelRow!;
		expect(resolve({ envelopeShape: 10, table: 0 }).table).toBe(-1);
		expect(resolve({ envelopeShape: 10, table: 3 }).table).toBe(3);
		expect(resolve({ envelopeShape: 0, table: -1 }).table).toBe(0);
	});
});

describe('table conversion between modes', () => {
	const cells = [
		{ note: true },
		{ table: 1 },
		{ shape: 15 },
		{},
		{ table: -1 },
		{ table: 1 },
		{}
	];

	it('keeps tables sounding the same when PT3 mode is turned on', async () => {
		const made = makeProject(cells, false);
		const before = await tablePlaying(made);
		writeHeldTablesForPt3(made.song.patterns, sequence);
		made.song.setSetting(PT3_MODE_SETTING, true);
		expect(before).toEqual([false, true, true, true, false, true, true]);
		expect(await tablePlaying(made)).toEqual(before);
		expect(cellsOf(made, 'table')).toEqual([0, 1, 1, 0, 0, 1, 0]);
		expect(cellsOf(made, 'envelopeShape')).toEqual([0, 0, 15, 0, 15, 0, 0]);
	});

	it('repeats a running envelope to turn its table off', () => {
		const made = makeProject([{ note: true, shape: 10, table: 1 }, {}, { table: -1 }], false);
		writeHeldTablesForPt3(made.song.patterns, sequence);
		expect(cellsOf(made, 'envelopeShape')).toEqual([10, 0, 10]);
		expect(cellsOf(made, 'table')).toEqual([1, 0, 0]);
		expect(made.pattern.patternRows[2]!.envelopeValue).toBe(0x100);
	});

	it('writes 0 where PT3 turned the table off when the mode is turned off', async () => {
		const made = makeProject(
			[{ note: true, shape: 15 }, { table: 1 }, { shape: 15 }, {}],
			true
		);
		const before = await tablePlaying(made);
		writeExplicitTableOff(made.song.patterns, { patternOrder: [0], loopPointId: 0 });
		made.song.setSetting(PT3_MODE_SETTING, false);
		expect(await tablePlaying(made)).toEqual(before);
		expect(cellsOf(made, 'table')).toEqual([0, 1, -1, 0]);
	});
});
