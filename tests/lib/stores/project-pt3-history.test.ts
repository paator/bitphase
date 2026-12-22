import { beforeEach, describe, expect, it } from 'vitest';
import { AY_CHIP_SCHEMA } from '@/lib/chips/ay/schema';
import { PT3_MODE_SETTING } from '@/lib/chips/ay/song-settings';
import { Project, Table } from '@/lib/models/project';
import { Effect, EffectType, Instrument, Pattern, Song } from '@/lib/models/song';
import { encodePt3 } from '@/lib/services/file/modules/pt3-export';
import { hasInexactLoop } from '@/lib/services/playback/project-sequences';
import { projectStore } from '@/lib/stores/project.svelte';
import { undoRedoStore } from '@/lib/stores/undo-redo.svelte';
import { numberToInstrumentId } from '@/lib/utils/instrument-id';

function makeSong(patternCount = 1, length = 64): Song {
	const song = new Song(AY_CHIP_SCHEMA);
	song.chipType = 'ay';
	song.patterns = Array.from(
		{ length: patternCount },
		(_, id) => new Pattern(id, length, AY_CHIP_SCHEMA)
	);
	return song;
}

function makeProject(songs: Song[], instrumentCount = 1): Project {
	const instruments = Array.from(
		{ length: instrumentCount },
		(_, index) => new Instrument(numberToInstrumentId(index + 1), `Lead ${index + 1}`, 'ay')
	);
	const tables = [new Table(0, [0], 0, 'Table 1')];
	return new Project('Title', 'Author', songs, 0, [0], tables, {}, instruments, 3);
}

function editEffects(rows: readonly number[], effect: Effect | null): boolean {
	const before = projectStore.patterns[0]![0]!;
	const after = projectStore.cloneForHistory(before);
	for (const row of rows) after.channels[2]!.rows[row]!.effects = [effect];
	const entry = projectStore.recordHistory(
		{ type: 'pattern.edit', label: 'Edit pattern', affectedDomains: ['patterns'] },
		[projectStore.createSetDiff(['patterns', 0, 0], before, after)],
		'pending'
	);
	if (entry) projectStore.updatePatterns(0, [after]);
	return entry !== null;
}

describe('project history in PT3 mode', () => {
	beforeEach(() => projectStore.applyProject(new Project()));

	it('starts a new history when an AY is added', () => {
		projectStore.applyProject(makeProject([makeSong()]));
		expect(projectStore.setPt3Mode(true)).toBe(true);
		expect(undoRedoStore.getUndoStackSize()).toBe(1);
		projectStore.addSong(makeSong());
		expect(undoRedoStore.getUndoStackSize()).toBe(0);
		undoRedoStore.undo();
		expect([projectStore.songs.length, projectStore.patterns.length]).toEqual([2, 2]);
		expect(projectStore.hasSongBanks).toBe(true);
	});

	it('lets unsupported cells be fixed one at a time', () => {
		const song = makeSong();
		song.setSetting(PT3_MODE_SETTING, true);
		for (const row of [0, 4]) {
			song.patterns[0]!.channels[2]!.rows[row]!.effects = [
				new Effect(EffectType.Speed, 0, 0)
			];
		}
		projectStore.applyProject(makeProject([song]));
		expect(editEffects([0], null)).toBe(true);
		expect(editEffects([4], null)).toBe(true);
		expect(editEffects([4], new Effect(EffectType.Speed, 0, 0))).toBe(false);
	});

	it('reverts an applied edit only when it adds a problem', () => {
		const song = makeSong();
		song.setSetting(PT3_MODE_SETTING, true);
		const project = makeProject([song]);
		project.tables[0]!.additive = true;
		projectStore.applyProject(project);
		const addInstrument = (id: string) => {
			const before = projectStore.cloneForHistory(projectStore.instruments);
			projectStore.instruments = [...projectStore.instruments, new Instrument(id, id, 'ay')];
			return projectStore.recordHistory(
				{ type: 'instrument.add', label: 'Add', affectedDomains: ['instruments'] },
				[projectStore.createSetDiff(['instruments'], before, projectStore.instruments)]
			);
		};
		expect(addInstrument('02')).not.toBeNull();
		expect(addInstrument('0W')).toBeNull();
		expect(projectStore.instruments.map(({ id }) => id)).toEqual(['01', '02']);
	});

	it('reports too many patterns before turning the mode on', () => {
		projectStore.applyProject(makeProject([makeSong(90), makeSong(90)]));
		expect(projectStore.pt3ActivationIssues()).toEqual([
			'Use at most 85 patterns per AY song.'
		]);
		expect(projectStore.setPt3Mode(true)).toBe(false);
		expect(projectStore.pt3Mode).toBe(false);
	});

	it('refuses to export instruments that do not fit the AYs', () => {
		const songs = [makeSong(), makeSong()];
		for (const song of songs) song.setSetting(PT3_MODE_SETTING, true);
		expect(() => encodePt3(makeProject(songs, 63))).toThrow('31 instruments');
		expect(encodePt3(makeProject(songs, 62)).length).toBeGreaterThan(0);
	});

	it('undoes a typed title in one step', () => {
		projectStore.applyProject(makeProject([makeSong(), makeSong()]));
		projectStore.setPt3Mode(true);
		undoRedoStore.clear();
		for (const title of ['N', 'Ne', 'New']) projectStore.setSongInfo(1, 'title', title);
		for (const title of ['L', 'Le']) projectStore.setSongInfo(0, 'title', title);
		expect(undoRedoStore.getUndoStackSize()).toBe(2);
		undoRedoStore.undo();
		expect([0, 1].map((index) => projectStore.songInfo(index).title)).toEqual(['Title', 'New']);
		undoRedoStore.undo();
		expect(projectStore.songInfo(1).title).toBe('Title');
		undoRedoStore.redo();
		expect(projectStore.songInfo(1).title).toBe('New');
	});

	it('detects AY orders that do not line up again', () => {
		const makeLoop = (length: number) => {
			const song = makeSong(1, length);
			song.sequence = {
				patternOrder: [0],
				loopPointId: 0,
				initialSpeed: 3,
				patternOrderColors: {}
			};
			return song;
		};
		expect(hasInexactLoop(makeProject([makeLoop(64), makeLoop(61)]))).toBe(true);
		expect(hasInexactLoop(makeProject([makeLoop(64), makeLoop(32)]))).toBe(false);
		expect(hasInexactLoop(makeProject([makeLoop(64)]))).toBe(false);
	});
});
