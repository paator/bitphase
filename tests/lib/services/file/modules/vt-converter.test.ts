import { describe, it, expect } from 'vitest';
import { PT3_MODE_SETTING } from '@/lib/chips/ay/song-settings';
import { convertVT2String } from '@/lib/services/file/modules/vt-converter';

describe('VT2Converter', () => {
	it('translates VT2 sample rows into mixer macros', () => {
		const vt2 = `[Module]
Title=Sample Macros
Author=Test
Speed=3
PlayOrder=0
NoteTable=0
ChipFreq=1773400
IntFreq=50

[Sample1]
T 00 00 0F
T 01 00 0C L
[Pattern0]
0000|1A|C-4 1000|--- ....|--- ....
0000|00|--- ....|--- ....|--- ....
0000|..|--- ....|--- ....|--- ....
`;

		const project = convertVT2String(vt2);
		const instrument = project.instruments.find((entry) => entry.id === '01');

		expect(project.songs[0].getSetting(PT3_MODE_SETTING)).toBe(true);
		expect(project.songs[0].patterns[0].patternRows.map((row) => row.noiseValue)).toEqual([
			0x1a, 0, 0
		]);
		expect(instrument?.macros?.volume?.values).toEqual([15, 12]);
		expect(instrument?.macros?.tone?.values).toEqual([true, true]);
		expect(instrument?.macros?.volume?.loop).toBe(1);
	});

	describe('TurboSound (2xAY) import', () => {
		it('keeps the instrument numbers of both chips', () => {
			const vt2 = `[Module]
Title=TurboSound Test
Author=Test
Speed=3
PlayOrder=0,1
NoteTable=0
ChipFreq=1773400
IntFreq=50

[Ornament1]
0,1,2,L3
[Sample1]
T 00 00 0F
T 01 00 0F L
[Pattern0]
0000 00 | C-4 1000 | --- .... | --- ....

[Module]
Title=Chip 2
Author=Test
Speed=3
PlayOrder=0,1
NoteTable=0
ChipFreq=1773400
IntFreq=50

[Ornament1]
0,2,4,L2
[Sample1]
T 00 00 0E
T 02 00 0E L
[Pattern0]
0000 00 | D-4 1000 | --- .... | --- ....
[Pattern1]
0000 00 | --- .... | E-4 1000 | --- ....
`;

			const project = convertVT2String(vt2);
			expect(project.songs.map((song) => song.getSetting(PT3_MODE_SETTING))).toEqual([
				true,
				true
			]);

			expect(project.songs).toHaveLength(2);
			expect(project.instruments.length).toBeGreaterThanOrEqual(2);

			expect(project.instruments.map(({ id, songIndex }) => [songIndex, id])).toEqual([
				[0, '01'],
				[1, '01']
			]);

			const song1 = project.songs[0];
			const song2 = project.songs[1];

			expect(song1.patterns.map((p) => p.id)).toEqual([0]);
			expect(song2.patterns.map((p) => p.id)).toEqual([0, 1]);
		});

		it('merges tables from both chips', () => {
			const vt2 = `[Module]
Title=Chip 1
Speed=3
PlayOrder=0
NoteTable=0
ChipFreq=1773400
IntFreq=50

[Ornament1]
0,1,L2
[Sample1]
T 00 00 0F
[Pattern0]
0000 00 | C-4 1010 | --- .... | --- ....

[Module]
Title=Chip 2
Speed=3
PlayOrder=0
NoteTable=0
ChipFreq=1773400
IntFreq=50

[Ornament1]
0,2,L1
[Sample1]
T 00 00 0F
[Pattern0]
0000 00 | D-4 1010 | --- .... | --- ....
`;

			const project = convertVT2String(vt2);

			expect(project.tables.length).toBe(2);
			expect(project.songs[0].patterns).toHaveLength(1);
			expect(project.songs[1].patterns).toHaveLength(1);
		});

		it('keeps the play order and pattern numbers of each module', () => {
			const vt2 = `[Module]
Title=Chip 1
Speed=3
PlayOrder=2,3,1
NoteTable=0
ChipFreq=1773400
IntFreq=50

[Sample1]
T 00 00 0F
[Pattern1]
0000 00 | C-4 1000 | --- .... | --- ....
[Pattern2]
0000 00 | D-4 1000 | --- .... | --- ....
[Pattern3]
0000 00 | E-4 1000 | --- .... | --- ....

[Module]
Title=Chip 2
Speed=3
PlayOrder=3,2,1
NoteTable=0
ChipFreq=1773400
IntFreq=50

[Sample1]
T 00 00 0F
[Pattern1]
0000 00 | F-4 1000 | --- .... | --- ....
[Pattern2]
0000 00 | G-4 1000 | --- .... | --- ....
[Pattern3]
0000 00 | A-4 1000 | --- .... | --- ....
`;

			const project = convertVT2String(vt2);

			expect(project.songs.map((song) => song.sequence?.patternOrder)).toEqual([
				[2, 3, 1],
				[3, 2, 1]
			]);
			for (const song of project.songs) {
				expect(song.patterns.map((p) => p.id)).toEqual([1, 2, 3]);
			}
		});

		it('does not duplicate patterns that one module repeats', () => {
			const vt2 = `[Module]
Title=Chip 1
Speed=3
PlayOrder=0,1,0
NoteTable=0
ChipFreq=1773400
IntFreq=50

[Sample1]
T 00 00 0F
[Pattern0]
0000 00 | C-4 1000 | --- .... | --- ....
[Pattern1]
0000 00 | D-4 1000 | --- .... | --- ....

[Module]
Title=Chip 2
Speed=3
PlayOrder=0,1,2
NoteTable=0
ChipFreq=1773400
IntFreq=50

[Sample1]
T 00 00 0F
[Pattern0]
0000 00 | E-4 1000 | --- .... | --- ....
[Pattern1]
0000 00 | F-4 1000 | --- .... | --- ....
[Pattern2]
0000 00 | G-4 1000 | --- .... | --- ....
`;

			const project = convertVT2String(vt2);

			expect(project.songs.map((song) => song.sequence?.patternOrder)).toEqual([
				[0, 1, 0],
				[0, 1, 2]
			]);
			expect(project.songs.map((song) => song.patterns.length)).toEqual([2, 3]);
		});

		it('keeps separate order lengths, loop points, and speeds', () => {
			const vt2 = `[Module]
Title=Chip 1
Speed=3
PlayOrder=0,1,L2,0
NoteTable=0
ChipFreq=1773400
IntFreq=50

[Sample1]
T 00 00 0F
[Pattern0]
0000 00 | C-4 1000 | --- .... | --- ....
[Pattern1]
0000 00 | D-4 1000 | --- .... | --- ....
[Pattern2]
0000 00 | E-4 1000 | --- .... | --- ....

[Module]
Title=Chip 2
Speed=5
PlayOrder=0,L1,3
NoteTable=0
ChipFreq=1773400
IntFreq=50

[Sample1]
T 00 00 0F
[Pattern0]
0000 00 | F-4 1000 | --- .... | --- ....
[Pattern1]
0000 00 | G-4 1000 | --- .... | --- ....
[Pattern3]
0000 00 | A-4 1000 | --- .... | --- ....
`;

			const project = convertVT2String(vt2);

			expect(project.songs.map((song) => song.sequence)).toEqual([
				{
					patternOrder: [0, 1, 2, 0],
					loopPointId: 2,
					initialSpeed: 3,
					patternOrderColors: {}
				},
				{ patternOrder: [0, 1, 3], loopPointId: 1, initialSpeed: 5, patternOrderColors: {} }
			]);
			expect(project.songs[1].patterns.map((p) => p.id)).toEqual([0, 1, 3]);
		});

		it('uses shared pattern order when both modules have same play order', () => {
			const vt2 = `[Module]
Title=Chip 1
Speed=3
PlayOrder=0,1,0
NoteTable=0
ChipFreq=1773400
IntFreq=50

[Sample1]
T 00 00 0F
[Pattern0]
0000 00 | C-4 1000 | --- .... | --- ....
[Pattern1]
0000 00 | D-4 1000 | --- .... | --- ....

[Module]
Title=Chip 2
Speed=3
PlayOrder=0,1,0
NoteTable=0
ChipFreq=1773400
IntFreq=50

[Sample1]
T 00 00 0F
[Pattern0]
0000 00 | E-4 1000 | --- .... | --- ....
[Pattern1]
0000 00 | F-4 1000 | --- .... | --- ....
`;

			const project = convertVT2String(vt2);

			expect(project.patternOrder).toEqual([0, 1, 0]);
			expect(project.songs[0].patterns).toHaveLength(2);
			expect(project.songs[1].patterns).toHaveLength(2);
		});
	});
});
