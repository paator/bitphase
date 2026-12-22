import { describe, expect, it } from 'vitest';
import { splitLegacyTurboSoundPT3 } from '@/lib/services/file/modules/pt3-to-vt2';
import { convertVT2String, loadPT3File } from '@/lib/services/file/modules/vt-converter';
import { encodePt3 } from '@/lib/services/file/modules/pt3-export';
import { readLastSpeedCommandOnRow } from '@/lib/services/audio/playback-speed';
import { NoteName, type Song } from '@/lib/models/song';

const PATTERNS_AT = 0x110;
const SAMPLE_AT = 0x240;
const STREAMS_AT = 0x260;
const NOTE_C1 = 0x50;
const SPEED = 9;
const MARKER = 0x62;

interface PatternSpec {
	note: number;
	speed?: number;
}

function makeModule(
	version: number,
	marker: number,
	positions: number[],
	patterns: Record<number, PatternSpec>
): ArrayBuffer {
	const data = new Uint8Array(0x400);
	const text = (at: number, value: string) =>
		[...value].forEach((char, index) => (data[at + index] = char.charCodeAt(0)));
	const word = (at: number, value: number) => data.set([value & 0xff, value >> 8], at);
	text(0, `ProTracker 3.${version} compilation of `.padEnd(99));
	data[MARKER] = marker;
	data[0x63] = 1;
	data[0x64] = 3;
	data.set([...positions.map((position) => position * 3), 0xff], 0xc9);
	word(0x67, PATTERNS_AT);
	word(0x69 + 2, SAMPLE_AT);
	data.set([0, 1, 1, 0x8f, 0, 0], SAMPLE_AT);
	let at = STREAMS_AT;
	for (const [index, { note, speed }] of Object.entries(patterns)) {
		const command = speed ? [SPEED] : [];
		const first = [0xd1, 0xcf, ...command, NOTE_C1 + note, ...(speed ? [speed] : []), 0xd0, 0];
		for (const [channel, stream] of [first, [0xb1, 2, 0xd0], [0xb1, 2, 0xd0]].entries()) {
			word(PATTERNS_AT + Number(index) * 6 + channel * 2, at);
			data.set(stream, at);
			at += stream.length;
		}
	}
	return data.buffer;
}

const load = (buffer: ArrayBuffer) => loadPT3File({ arrayBuffer: async () => buffer } as File);
const firstNote = (song: Song, id: number) =>
	song.patterns.find((pattern) => pattern.id === id)!.channels[0]!.rows[0]!.note;
const speedAt = (song: Song, id: number) =>
	readLastSpeedCommandOnRow(song.patterns.find((pattern) => pattern.id === id)!.channels, 0)
		?.parameter;

const patterns = {
	0: { note: 4, speed: 5 },
	1: { note: 7 },
	46: { note: 2, speed: 8 },
	47: { note: 0, speed: 4 }
};

describe('TurboSound inside one PT3 module', () => {
	it.each([
		{ version: 7, marker: 48 },
		{ version: 6, marker: 0x20 }
	])('imports both AYs from a 3.$version module', async ({ version, marker }) => {
		const project = await load(makeModule(version, marker, [47, 46], patterns));
		expect(project.songs).toHaveLength(2);
		const [first, second] = project.songs as [Song, Song];
		expect(first.sequence!.patternOrder).toEqual([0, 1]);
		expect(second.sequence!.patternOrder).toEqual([0, 1]);
		expect([firstNote(first, 0).name, firstNote(first, 1).name]).toEqual([
			NoteName.C,
			NoteName.D
		]);
		expect([firstNote(second, 0).name, firstNote(second, 1).name]).toEqual([
			NoteName.E,
			NoteName.G
		]);
	});

	it('shares speed commands and prefers the second AY', async () => {
		const { songs } = await load(makeModule(7, 48, [47, 46], patterns));
		expect(songs.map((song) => speedAt(song, 0))).toEqual([5, 5]);
		expect(songs.map((song) => speedAt(song, 1))).toEqual([8, 8]);
	});

	it('gives both AYs the instruments of the module', async () => {
		const { songs, instruments } = await load(makeModule(7, 48, [47], patterns));
		const [first, second] = [0, 1].map((songIndex) =>
			instruments.filter((instrument) => instrument.songIndex === songIndex)
		);
		expect(first!.length).toBeLessThanOrEqual(31);
		expect(second!.map(({ id, macros }) => [id, macros])).toEqual(
			first!.map(({ id, macros }) => [id, macros])
		);
		for (const song of songs) {
			expect(song.patterns[0]!.channels[0]!.rows[0]!.instrument).toBe(1);
		}
	});

	it('exports as two 3.7 modules and imports them again', async () => {
		const project = await load(makeModule(6, 0x20, [47, 46], patterns));
		const bytes = encodePt3(project);
		expect(String.fromCharCode(...bytes.slice(-4))).toBe('02TS');
		const reopened = await load(bytes.buffer);
		expect(reopened.songs.map((song) => firstNote(song, 0).name)).toEqual([
			NoteName.C,
			NoteName.E
		]);
	});

	it.each([
		{ name: 'a normal 3.7 module', version: 7, marker: 0x20, positions: [0, 1] },
		{ name: 'a normal 3.6 module', version: 6, marker: 0x20, positions: [0, 1] },
		{ name: 'a 3.7 module with an empty marker', version: 7, marker: 0, positions: [0, 1] },
		{ name: 'a 3.6 module without paired patterns', version: 6, marker: 0x20, positions: [40] }
	])('keeps $name as one AY', async ({ version, marker, positions }) => {
		const all = { ...patterns, 40: { note: 1 } };
		const buffer = makeModule(version, marker, positions, all);
		expect(splitLegacyTurboSoundPT3(buffer)).toBeNull();
		expect((await load(buffer)).songs).toHaveLength(1);
	});
});

it('reads envelope periods that Vortex Tracker saved as notes', () => {
	const project = convertVT2String(
		'[Module]\nVersion=3.7\nNoteTable=2\nPlayOrder=L0\n\n[Pattern0]\nC-3|..|--- .E.. ....|--- .... ....|--- .... ....\n..34|..|--- .E.. ....|--- .... ....|--- .... ....\n'
	);
	const [asNote, asHex] = project.songs[0]!.patterns[0]!.patternRows;
	expect(asNote!.envelopeValue).toBe(0x34);
	expect(asHex!.envelopeValue).toBe(0x34);
});
