import { describe, expect, it } from 'vitest';
import { encodePt3 } from '@/lib/services/file/modules/pt3-export';
import { splitTurboSoundPT3 } from '@/lib/services/file/modules/pt3-to-vt2';
import { convertVT2String, loadPT3File } from '@/lib/services/file/modules/vt-converter';
import { joinTurboSoundOrders } from '@/lib/chips/ay/pt3-turbosound-orders';
import { itemsForSong } from '@/lib/utils/song-bank';
import { projectStore } from '@/lib/stores/project.svelte';
import { NoteName } from '@/lib/models/song';
import { makeTurboSoundProject } from '../../../../helpers/turbosound-project';

const load = (bytes: Uint8Array<ArrayBuffer>) =>
	loadPT3File({ arrayBuffer: async () => bytes.buffer } as File);

function makeThreeAyProject() {
	const project = makeTurboSoundProject();
	const [third] = makeTurboSoundProject().songs;
	third.sequence = {
		patternOrder: [1, 0, 1],
		loopPointId: 1,
		initialSpeed: 7,
		patternOrderColors: {}
	};
	project.songs.push(third);
	return project;
}

function vortexModule(ornaments: number[][], used: number[]): string {
	const rows = used.map(
		(id) => `....|..|C-4 1F${id.toString(16).toUpperCase()}F ....|--- .... ....|--- .... ....`
	);
	return [
		'[Module]\nVersion=3.7\nNoteTable=2\nSpeed=3\nPlayOrder=L0\n',
		...ornaments.map((steps, index) => `[Ornament${index + 1}]\nL${steps.join(',')}\n`),
		'[Sample1]\nTnE +000_ +00_ F_ L\n',
		`[Pattern0]\n${rows.join('\n')}\n`
	].join('\n');
}

const bank = (start: number) => Array.from({ length: 15 }, (_, index) => [start + index]);
const allSlots = Array.from({ length: 15 }, (_, index) => index + 1);

function playedOrnaments(content: string): number[][] {
	const { songs, tables } = convertVT2String(content);
	return songs.map((song, songIndex) =>
		song.patterns[0]!.channels[0]!.rows.map(
			(row) =>
				itemsForSong(tables, songIndex).find((table) => table.id === row.table - 1)!
					.rows[0]!
		)
	);
}

describe('PT3 with three AYs', () => {
	it('exports the 03TS layout and imports it again', async () => {
		const project = makeThreeAyProject();
		const bytes = encodePt3(project);
		expect(new TextDecoder().decode(bytes.slice(-4))).toBe('03TS');
		expect(splitTurboSoundPT3(bytes.buffer)).toHaveLength(3);

		const reopened = await load(bytes);
		expect(reopened.songs).toHaveLength(3);
		expect(reopened.songs.map((song) => song.sequence!.initialSpeed)).toEqual([4, 2, 7]);
		expect(reopened.songs.map((song) => song.sequence!.loopPointId)).toEqual([2, 1, 1]);
		expect(reopened.songs[2]!.sequence!.patternOrder).toEqual([0, 1, 0]);
		expect(reopened.songs[2]!.patterns[0]!.channels[0]!.rows[0]!.note.name).toBe(
			NoteName.CSharp
		);
	});

	it('gives each AY its own instruments 1 to V', async () => {
		const { songs, instruments } = await load(encodePt3(makeThreeAyProject()));
		for (const [songIndex, song] of songs.entries()) {
			const own = instruments.filter((instrument) => instrument.songIndex === songIndex);
			expect(own).toHaveLength(31);
			expect(own[0]!.id).toBe('01');
			expect(own[30]!.id).toBe('0V');
			expect(song.patterns[0]!.channels[0]!.rows[0]!.instrument).toBe(1);
		}
	});

	it('keeps the title and author of each AY', async () => {
		const project = makeThreeAyProject();
		project.name = 'Intro [1]';
		project.author = 'n1k-o';
		project.songs[1]!.title = 'Intro [2]';
		project.songs[2]!.author = '';
		const modules = splitTurboSoundPT3(encodePt3(project).buffer).map((buffer) =>
			new TextDecoder().decode(buffer.slice(0x1e, 0x62))
		);
		expect(modules.map((text) => text.slice(0, 32).trimEnd())).toEqual([
			'Intro [1]',
			'Intro [2]',
			'Intro [1]'
		]);
		expect(modules.map((text) => text.slice(36).trimEnd())).toEqual(['n1k-o', 'n1k-o', '']);

		const reopened = await load(encodePt3(project));
		expect([reopened.name, reopened.author]).toEqual(['Intro [1]', 'n1k-o']);
		expect(reopened.songs.map(({ title, author }) => [title, author])).toEqual([
			[undefined, undefined],
			['Intro [2]', undefined],
			[undefined, '']
		]);
	});

	it('rejects module sizes that do not match the file', () => {
		const bytes = encodePt3(makeThreeAyProject());
		bytes[bytes.length - 6]! ^= 1;
		expect(() => splitTurboSoundPT3(bytes.buffer)).toThrow('module sizes');
	});

	it('imports three modules from one Vortex text file', () => {
		const text = [1, 2, 3].map((id) => vortexModule([[id]], [1])).join('\n');
		expect(playedOrnaments(text)).toEqual([[1], [2], [3]]);
	});

	it('keeps all fifteen ornaments of each AY under their own numbers', () => {
		const text = [0, 20, 40].map((start) => vortexModule(bank(start), allSlots)).join('\n');
		expect(playedOrnaments(text)).toEqual([0, 20, 40].map((start) => bank(start).flat()));
		expect(convertVT2String(text).tables.every(({ id }) => id < 15)).toBe(true);
	});

	it('joins three separate orders into one shared order', () => {
		const { songs } = makeThreeAyProject();
		songs.forEach((song) => {
			song.sequence = { ...songs[0]!.sequence!, initialSpeed: 4 };
			song.patterns = songs[0]!.patterns;
		});
		const lanes = songs.map((song) => ({ patterns: song.patterns, sequence: song.sequence! }));
		expect(joinTurboSoundOrders(lanes)?.patterns).toHaveLength(3);
		songs[2]!.sequence!.patternOrder = [1, 1, 0, 0];
		const joined = joinTurboSoundOrders(lanes)!;
		expect(joined.sequence.patternOrder).not.toEqual([1, 1, 0, 0]);
		expect(joined.patterns).toHaveLength(3);
	});

	it.each([0, 1, 2])('removes one AY and keeps the others unchanged (%i)', async (removed) => {
		const source = makeThreeAyProject();
		source.name = 'One';
		source.songs[1]!.title = 'Two';
		const before = await load(encodePt3(source));
		projectStore.applyProject(await load(encodePt3(source)));
		projectStore.removeSong(removed);

		const kept = [0, 1, 2].filter((index) => index !== removed);
		const modules = (project: Parameters<typeof encodePt3>[0]) =>
			splitTurboSoundPT3(encodePt3(project).buffer).map((buffer) => [
				...new Uint8Array(buffer)
			]);
		const expected = modules(before);
		expect(modules(projectStore.getCurrentProject())).toEqual(
			kept.map((index) => expected[index])
		);
	});

	it('goes back to one shared order and one instrument list with the last AY', async () => {
		projectStore.applyProject(await load(encodePt3(makeThreeAyProject())));
		projectStore.removeSong(0);
		projectStore.removeSong(0);
		expect(projectStore.songs).toHaveLength(1);
		expect(projectStore.pt3Mode).toBe(true);
		expect(projectStore.independentOrders).toBe(false);
		expect(projectStore.hasSongBanks).toBe(false);
		expect(projectStore.patternOrder).toEqual([0, 1, 0]);
		expect([projectStore.loopPointId, projectStore.getInitialSpeed()]).toEqual([1, 7]);
		expect(projectStore.instruments).toHaveLength(31);
		expect((await load(encodePt3(projectStore.getCurrentProject()))).songs).toHaveLength(1);
		expect(projectStore.canAddSong({ chipType: 'ay' })).toBe(true);
	});
});
