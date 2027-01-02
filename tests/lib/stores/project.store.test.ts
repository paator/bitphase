import { beforeEach, describe, expect, it } from 'vitest';
import { Effect, EffectType, Song } from '../../../src/lib/models/song';
import { AY_CHIP_SCHEMA } from '../../../src/lib/chips/ay/schema';
import { PT3_MODE_SETTING } from '../../../src/lib/chips/ay/song-settings';
import { NES_CHIP_SCHEMA } from '../../../src/lib/chips/nes/schema';
import { projectStore } from '../../../src/lib/stores/project.svelte';
import { Project, Table } from '../../../src/lib/models/project';
import { undoRedoStore } from '../../../src/lib/stores/undo-redo.svelte';
import { FileImportService } from '../../../src/lib/services/file/project/file-import';
import { makeTurboSoundProject } from '../../helpers/turbosound-project';
import { FileExportService } from '../../../src/lib/services/file/project/file-export';

describe('projectStore.addSong', () => {
	beforeEach(() => {
		projectStore.applyProject(new Project());
	});

	it('creates instrument 01 for the first NES song on an empty project', () => {
		const song = new Song(NES_CHIP_SCHEMA);
		song.chipType = 'nes';

		projectStore.addSong(song);

		expect(projectStore.instruments).toHaveLength(1);
		expect(projectStore.instruments[0].id).toBe('01');
		expect(projectStore.instruments[0].chipType).toBe('nes');
	});

	it('creates instrument 01 for the first AY song on an empty project', () => {
		const song = new Song(AY_CHIP_SCHEMA);
		song.chipType = 'ay';

		projectStore.addSong(song);

		expect(projectStore.instruments).toHaveLength(1);
		expect(projectStore.instruments[0].id).toBe('01');
		expect(projectStore.instruments[0].chipType).toBe('ay');
	});

	it('assigns the next free id when adding a second chip type', () => {
		const aySong = new Song(AY_CHIP_SCHEMA);
		aySong.chipType = 'ay';
		const nesSong = new Song(NES_CHIP_SCHEMA);
		nesSong.chipType = 'nes';

		projectStore.addSong(aySong);
		projectStore.addSong(nesSong);

		expect(projectStore.instruments).toHaveLength(2);
		expect(projectStore.instruments.map((instrument) => instrument.id)).toEqual(['01', '02']);
		expect(projectStore.instruments.map((instrument) => instrument.chipType)).toEqual([
			'ay',
			'nes'
		]);
	});

	it('does not keep leftover NES pattern channels when adding AY after a new project', () => {
		const nesSong = new Song(NES_CHIP_SCHEMA);
		nesSong.chipType = 'nes';
		projectStore.addSong(nesSong);

		const leftoverNesPatterns = projectStore.patterns[0];
		expect(leftoverNesPatterns[0].channels.map((channel) => channel.label)).toEqual([
			'Pulse 1',
			'Pulse 2',
			'Triangle',
			'Noise',
			'DPCM'
		]);

		projectStore.applyProject(new Project());
		projectStore.updatePatterns(0, leftoverNesPatterns);

		const aySong = new Song(AY_CHIP_SCHEMA);
		aySong.chipType = 'ay';
		projectStore.addSong(aySong);

		expect(projectStore.songs).toHaveLength(1);
		expect(projectStore.songs[0].chipType).toBe('ay');
		expect(projectStore.patterns).toHaveLength(1);
		expect(projectStore.patterns[0][0].channels.map((channel) => channel.label)).toEqual([
			'A',
			'B',
			'C'
		]);
	});

	it('ignores pattern writes when no song exists at that index', () => {
		const nesSong = new Song(NES_CHIP_SCHEMA);
		nesSong.chipType = 'nes';
		projectStore.addSong(nesSong);
		const nesPatterns = projectStore.patterns[0];

		projectStore.applyProject(new Project());
		projectStore.updatePatterns(0, nesPatterns);

		expect(projectStore.songs).toHaveLength(0);
		expect(projectStore.patterns).toHaveLength(0);
	});

	it('copies interrupt frequency onto the next song', () => {
		const aySong = new Song(AY_CHIP_SCHEMA);
		aySong.chipType = 'ay';
		aySong.interruptFrequency = 60;
		const nesSong = new Song(NES_CHIP_SCHEMA);
		nesSong.chipType = 'nes';
		nesSong.interruptFrequency = 50;

		projectStore.addSong(aySong);
		projectStore.addSong(nesSong);

		expect(projectStore.songs[0].interruptFrequency).toBe(60);
		expect(projectStore.songs[1].interruptFrequency).toBe(60);
		expect(projectStore.settings.interruptFrequency).toBe(60);
	});

	it('seeds tempo from the first song interrupt rate', () => {
		const song = new Song(AY_CHIP_SCHEMA);
		song.chipType = 'ay';
		song.interruptFrequency = 60;

		projectStore.addSong(song);

		expect(projectStore.getTempo()).toBe(150);
		expect(projectStore.getInitialSpeed()).toBe(3);
	});

	it('keeps an explicit tempo when another song is added', () => {
		const first = new Song(AY_CHIP_SCHEMA);
		first.chipType = 'ay';
		first.interruptFrequency = 50;
		projectStore.addSong(first);
		projectStore.settings.tempo = 0;

		const second = new Song(NES_CHIP_SCHEMA);
		second.chipType = 'nes';
		second.interruptFrequency = 60;
		projectStore.addSong(second);

		expect(projectStore.getTempo()).toBe(0);
		const saved = projectStore.getCurrentProject();
		expect(saved.tempo).toBe(0);
		expect(saved.initialSpeed).toBe(3);
	});

	it('keeps existing song patterns when adding another song', () => {
		const aySong = new Song(AY_CHIP_SCHEMA);
		aySong.chipType = 'ay';
		const nesSong = new Song(NES_CHIP_SCHEMA);
		nesSong.chipType = 'nes';

		projectStore.addSong(aySong);
		projectStore.addSong(nesSong);

		expect(projectStore.patterns).toHaveLength(2);
		expect(projectStore.patterns[0][0].channels.map((channel) => channel.label)).toEqual([
			'A',
			'B',
			'C'
		]);
		expect(projectStore.patterns[1][0].channels.map((channel) => channel.label)).toEqual([
			'Pulse 1',
			'Pulse 2',
			'Triangle',
			'Noise',
			'DPCM'
		]);
	});
});

describe('projectStore .pt3 module mode', () => {
	beforeEach(() => {
		projectStore.applyProject(new Project());
		const song = new Song(AY_CHIP_SCHEMA);
		song.chipType = 'ay';
		projectStore.addSong(song);
	});

	it('converts all AY periods and disables dithering in one PT3 undo step', () => {
		const second = new Song(AY_CHIP_SCHEMA);
		second.chipType = 'ay';
		projectStore.addSong(second);
		projectStore.setEnvelopePitchDithering('ay', true);
		projectStore.patterns[0][0].patternRows[0].envelopeValue = 10.25;
		projectStore.patterns[1][0].patternRows[0].envelopeValue = 10.75;
		const state = () =>
			projectStore.songs.map((song) => [
				song.getSetting('envelopePitchDithering'),
				song.patterns[0].patternRows[0].envelopeValue
			]);
		const rounded = [[false, 10], [false, 11]];
		expect(projectStore.setPt3Mode(true)).toBe(true);
		expect(state()).toEqual(rounded);
		projectStore.setEnvelopePitchDithering('ay', true);
		expect(state()).toEqual(rounded);
		undoRedoStore.undo();
		expect(projectStore.pt3Mode).toBe(false);
		expect(state()).toEqual([[true, 10.25], [true, 10.75]]);
		undoRedoStore.redo();
		expect(projectStore.pt3Mode).toBe(true);
		expect(state()).toEqual(rounded);
		expect(projectStore.setPt3Mode(false)).toBe(true);
		expect(state()).toEqual(rounded);
	});

	it('normalizes older projects with both PT3 and dithering enabled', () => {
		const project = projectStore.getCurrentProject();
		const song = project.songs[0];
		song.setSetting(PT3_MODE_SETTING, true);
		song.setSetting('envelopePitchDithering', true);
		song.patterns[0].patternRows[0].envelopeValue = 0.125;
		projectStore.applyProject(project);
		expect(projectStore.pt3Mode).toBe(true);
		expect(projectStore.songs[0].getSetting('envelopePitchDithering')).toBe(false);
		expect(projectStore.patterns[0][0].patternRows[0].envelopeValue).toBe(1);
	});

	it('preserves mode and allows two additional AY songs', async () => {
		expect(projectStore.setPt3Mode(true)).toBe(true);
		expect(projectStore.getTempo()).toBe(0);
		const saved = FileExportService.serializeProject(projectStore.getCurrentProject());
		projectStore.applyProject(await FileImportService.reconstructFromJsonAsync(saved));
		expect(projectStore.pt3Mode).toBe(true);

		projectStore.addSong(new Song(NES_CHIP_SCHEMA));
		expect(projectStore.songs).toHaveLength(1);
		const second = new Song(AY_CHIP_SCHEMA);
		second.chipType = 'ay';
		projectStore.addSong(second);
		expect(projectStore.songs).toHaveLength(2);
		expect(second.getSetting(PT3_MODE_SETTING)).toBe(true);
		expect(projectStore.pt3ActivationIssues()).toEqual([]);
		expect(projectStore.canAddSong({ chipType: 'ay' })).toBe(true);

		projectStore.setSongOrderField(0, 'initialSpeed', 5);
		const third = new Song(AY_CHIP_SCHEMA);
		third.chipType = 'ay';
		projectStore.addSong(third);
		expect(projectStore.songs).toHaveLength(3);
		expect(projectStore.orderForSong(2)).toEqual(projectStore.orderForSong(0));
		expect(projectStore.orderForSong(2).initialSpeed).toBe(5);
		expect(projectStore.canAddSong({ chipType: 'ay' })).toBe(false);
	});

	it('keeps PT3 mode on when opening an imported module with out-of-profile content', () => {
		const project = projectStore.getCurrentProject();
		project.songs[0].setSetting(PT3_MODE_SETTING, true);
		project.tables = [new Table(0, [1], 0, 'Unsupported', true)];
		projectStore.applyProject(project);
		expect(projectStore.pt3Mode).toBe(true);
		expect(projectStore.tables[0].additive).toBe(true);
	});

	it('moves existing envelope slides into channel effects when enabling PT3 mode', () => {
		const pattern = projectStore.patterns[0][0];
		pattern.patternRows[0].envelopeEffect = new Effect(EffectType.SlideDown, 3, 4);
		for (const channel of pattern.channels) {
			channel.rows[0].effects = [new Effect(EffectType.Speed, 0, 6)];
		}

		expect(projectStore.setPt3Mode(true)).toBe(true);
		const changed = projectStore.patterns[0][0];
		expect(changed.patternRows[0].envelopeEffect).toBeNull();
		expect(changed.channels.map((channel) => channel.rows[0].effects)).toEqual([
			[new Effect(EffectType.EnvelopeSlideDown, 3, 4)],
			[null],
			[new Effect(EffectType.Speed, 0, 6)]
		]);
		expect(changed.channels.map((channel) => channel.effectColumnCount)).toEqual([1, 1, 1]);

		undoRedoStore.undo();
		expect(projectStore.pt3Mode).toBe(false);
		expect(projectStore.patterns[0][0].patternRows[0].envelopeEffect).toEqual(
			new Effect(EffectType.SlideDown, 3, 4)
		);
	});

	it('moves envelope slides past the envelope that would cancel them in PT3 mode', () => {
		const pattern = projectStore.patterns[0][0];
		const slide = new Effect(EffectType.SlideDown, 3, 4);
		const speed = new Effect(EffectType.Speed, 0, 6);
		const toneSlide = new Effect(EffectType.SlideUp, 1, 1);
		const moved = new Effect(EffectType.EnvelopeSlideDown, 3, 4);
		for (const row of [0, 1, 2]) {
			pattern.patternRows[row].envelopeEffect = slide;
			pattern.channels[1].rows[row].envelopeShape = 10;
		}
		pattern.channels[1].rows[1].effects = [speed];
		pattern.channels[2].rows[1].effects = [speed];
		pattern.channels[1].rows[2].effects = [speed];
		pattern.channels[2].rows[2].effects = [toneSlide];

		expect(projectStore.setPt3Mode(true)).toBe(true);
		const { channels } = projectStore.patterns[0][0];
		const effects = (row: number) => channels.map((channel) => channel.rows[row].effects);
		expect(effects(0)).toEqual([[null], [moved], [null]]);
		expect(effects(1)[0]).toEqual([null]);
		expect(effects(1).flat()).toEqual(expect.arrayContaining([moved, speed]));
		expect(effects(2)).toEqual([[speed], [moved], [toneSlide]]);
	});

	it('reports a row where every cell that keeps the envelope slide is taken', () => {
		const pattern = projectStore.patterns[0][0];
		pattern.patternRows[0].envelopeEffect = new Effect(EffectType.SlideDown, 3, 4);
		pattern.channels[2].rows[0].envelopeShape = 10;
		pattern.channels[2].rows[0].effects = [new Effect(EffectType.SlideUp, 1, 1)];
		expect(projectStore.setPt3Mode(true)).toBe(false);
	});

	it('drops a cancelled envelope slide when switching PT3 mode off', () => {
		expect(projectStore.setPt3Mode(true)).toBe(true);
		const pattern = projectStore.patterns[0][0];
		pattern.channels[0].rows[0].effects = [new Effect(EffectType.EnvelopeSlideDown, 3, 4)];
		pattern.channels[1].rows[0].envelopeShape = 10;

		expect(projectStore.setPt3Mode(false)).toBe(true);
		expect(pattern.channels[0].rows[0].effects).toEqual([null]);
		expect(pattern.patternRows[0].envelopeEffect).toBeFalsy();
	});

	it('restores PT3 slides and command aliases when switching off and keeps collisions intact', () => {
		expect(projectStore.setPt3Mode(true)).toBe(true);
		const pattern = projectStore.patterns[0][0];
		const channel = pattern.channels[0];
		channel.rows[0].effects = [new Effect(EffectType.EnvelopeSlideDown, 3, 4)];
		channel.rows[1].effects = [new Effect(0xb, 0, 7)];
		channel.rows[2].effects = [new Effect(EffectType.EnvelopeSlideUp, 3, 5)];
		pattern.patternRows[2].envelopeEffect = new Effect(EffectType.SlideDown, 2, 6);

		expect(projectStore.setPt3Mode(false)).toBe(true);
		expect(channel.rows[0].effects[0]).toBeNull();
		expect(pattern.patternRows[0].envelopeEffect).toEqual(
			new Effect(EffectType.SlideDown, 3, 4)
		);
		expect(channel.rows[1].effects[0]).toEqual(new Effect(EffectType.Speed, 0, 7));
		expect(channel.rows[2].effects[0]).toEqual(new Effect(EffectType.EnvelopeSlideUp, 3, 5));
		expect(pattern.patternRows[2].envelopeEffect).toEqual(
			new Effect(EffectType.SlideDown, 2, 6)
		);

		undoRedoStore.undo();
		expect(projectStore.pt3Mode).toBe(true);
		expect(projectStore.patterns[0][0].channels[0].rows[0].effects[0]).toEqual(
			new Effect(EffectType.EnvelopeSlideDown, 3, 4)
		);
	});

	it('uses one effect column and moves speed changes to a free channel', () => {
		const pattern = projectStore.patterns[0][0];
		const slide = new Effect(EffectType.SlideUp, 1, 4);
		const speed = new Effect(EffectType.Speed, 0, 5);
		pattern.channels[0].rows[0].effects = [slide, speed];
		pattern.channels[0].rows[1].effects = [null, slide];
		pattern.channels[0].effectColumnCount = 2;

		expect(projectStore.setPt3Mode(true)).toBe(true);
		const { channels } = projectStore.patterns[0][0];
		expect(channels.map((channel) => channel.effectColumnCount)).toEqual([1, 1, 1]);
		expect(channels.map((channel) => channel.rows[0].effects)).toEqual([
			[slide],
			[speed],
			[null]
		]);
		expect(channels[0].rows[1].effects).toEqual([slide]);
		undoRedoStore.undo();
		expect(projectStore.patterns[0][0].channels[0].rows[0].effects).toEqual([slide, speed]);
	});

	it('rewrites noise cells when the mode changes, and undoes it', () => {
		const noise = () =>
			projectStore.patterns[0][0].patternRows.slice(0, 5).map((row) => row.noiseValue);
		[0, 6, 0, -1, 0].forEach((value, row) => {
			projectStore.patterns[0][0].patternRows[row].noiseValue = value;
		});
		projectStore.setPt3Mode(true);
		expect(noise()).toEqual([0, 6, 6, 0, 0]);
		projectStore.setPt3Mode(false);
		expect(noise()).toEqual([0, 6, 6, -1, 0]);
		undoRedoStore.undo();
		undoRedoStore.undo();
		expect(noise()).toEqual([0, 6, 0, -1, 0]);
	});

	it('rejects activation when one channel needs two effects on a row', () => {
		const { channels } = projectStore.patterns[0][0];
		const effects = [
			new Effect(EffectType.SlideUp, 1, 4),
			new Effect(EffectType.SamplePosition, 0, 0)
		];
		channels[0].rows[0].effects = [...effects];
		channels[0].effectColumnCount = 2;
		expect(projectStore.pt3ActivationIssues()).toEqual([
			expect.stringContaining('AY 1, pattern 00: use one effect per channel')
		]);
		expect(projectStore.setPt3Mode(true)).toBe(false);
		expect(channels[0].rows[0].effects).toEqual(effects);
	});

	it('rejects edits that add an effect column in PT3 mode', () => {
		expect(projectStore.setPt3Mode(true)).toBe(true);
		const original = projectStore.patterns[0][0];
		const edited = projectStore.cloneForHistory(original);
		edited.channels[0].effectColumnCount = 2;
		expect(
			projectStore.recordHistory(
				{ type: 'pattern.edit', label: 'Script', affectedDomains: ['patterns'] },
				[projectStore.createSetDiff(['patterns', 0, 0], original, edited)],
				'pending'
			)
		).toBeNull();
	});

	it('rejects activation while an existing ornament uses additive playback', () => {
		projectStore.tables = [new Table(0, [1], 0, 'Unsupported', true)];
		expect(projectStore.setPt3Mode(true)).toBe(false);
		expect(projectStore.pt3Mode).toBe(false);
		expect(projectStore.getTempo()).toBe(125);
		expect(projectStore.tables[0].additive).toBe(true);
	});

	it('rejects pending pattern edits and reverts already-applied table edits', () => {
		expect(projectStore.setPt3Mode(true)).toBe(true);
		const original = projectStore.patterns[0][0];
		const edited = projectStore.cloneForHistory(original);
		edited.channels[0].rows[0].effects = [new Effect(EffectType.Vibrato)];
		expect(
			projectStore.recordHistory(
				{ type: 'pattern.edit', label: 'Vibrato', affectedDomains: ['patterns'] },
				[projectStore.createSetDiff(['patterns', 0, 0], original, edited)],
				'pending'
			)
		).toBeNull();
		expect(projectStore.patterns[0][0]).toBe(original);

		const before = projectStore.tables;
		projectStore.tables = [new Table(0, [1], 0, 'Unsupported', true)];
		expect(
			projectStore.recordCoalescedHistory(
				'table.update',
				{ type: 'table.update', label: 'Additive ornament', affectedDomains: ['tables'] },
				[projectStore.createSetDiff(['tables'], before, projectStore.tables)]
			)
		).toBe(false);
		expect(projectStore.tables).toEqual(before);
		undoRedoStore.undo();
		expect(projectStore.pt3Mode).toBe(false);
		expect(projectStore.getTempo()).toBe(125);
		undoRedoStore.redo();
		expect(projectStore.pt3Mode).toBe(true);
		expect(projectStore.getTempo()).toBe(0);
	});
});

describe('projectStore separate PT3 orders', () => {
	function addSharedTurboSound(): void {
		projectStore.applyProject(new Project());
		for (let index = 0; index < 2; index++) {
			const song = new Song(AY_CHIP_SCHEMA);
			song.chipType = 'ay';
			projectStore.addSong(song);
		}
	}

	it('gives each AY its own order and keeps shared speed commands on both', () => {
		addSharedTurboSound();
		projectStore.patterns[1][0].channels[1].rows[4].effects = [
			new Effect(EffectType.Speed, 0, 5)
		];
		expect(projectStore.setPt3Mode(true)).toBe(true);
		expect(projectStore.independentOrders).toBe(true);
		expect(projectStore.patterns[0][0].channels[2].rows[4].effects).toContainEqual(
			new Effect(EffectType.Speed, 0, 5)
		);

		const firstOrder = projectStore.orderForSong(0).patternOrder;
		projectStore.setSongOrderField(1, 'patternOrder', [0, 0, 0]);
		projectStore.setSongOrderField(1, 'loopPointId', 2);
		projectStore.recordHistory(
			{ type: 'patternOrder.add', label: 'Extend AY 2', affectedDomains: ['songs'] },
			[
				projectStore.createSetDiff(
					['songs', 1, 'sequence', 'patternOrder'],
					[0],
					[0, 0, 0]
				),
				projectStore.createSetDiff(['songs', 1, 'sequence', 'loopPointId'], 0, 2)
			]
		);
		expect(projectStore.orderForSong(0).patternOrder).toEqual(firstOrder);
		undoRedoStore.undo();
		expect(projectStore.orderForSong(1)).toMatchObject({ patternOrder: [0], loopPointId: 0 });
		undoRedoStore.redo();
		expect(projectStore.orderForSong(1)).toMatchObject({
			patternOrder: [0, 0, 0],
			loopPointId: 2
		});
	});

	it('copies only speed commands that change the speed, and resolves conflicts', () => {
		addSharedTurboSound();
		const speedAt = (lane: number, row: number) =>
			projectStore.patterns[lane][0].channels
				.flatMap((channel) => channel.rows[row].effects)
				.filter((effect) => effect !== null);
		const [first, second] = projectStore.patterns.map(([pattern]) => pattern.channels[0].rows);
		first[0].effects = [new Effect(EffectType.Speed, 0, 5)];
		first[8].effects = [new Effect(EffectType.Speed, 0, 5)];
		first[16].effects = [new Effect(EffectType.Speed, 0, 7)];
		second[16].effects = [new Effect(EffectType.Speed, 0, 5)];

		expect(projectStore.setPt3Mode(true)).toBe(true);
		expect(speedAt(1, 0)).toEqual([new Effect(EffectType.Speed, 0, 5)]);
		expect(speedAt(1, 8)).toEqual([]);
		expect(speedAt(0, 16)).toEqual([new Effect(EffectType.Speed, 0, 5)]);
	});

	it('returns to the original shared order when PT3 mode is turned on and off', () => {
		addSharedTurboSound();
		const { patternOrder, patterns } = projectStore;
		projectStore.setPt3Mode(true);
		expect(projectStore.setPt3Mode(false)).toBe(true);
		expect(projectStore.independentOrders).toBe(false);
		expect(projectStore.patternOrder).toEqual(patternOrder);
		expect(projectStore.patterns.map((lane) => lane.length)).toEqual(
			patterns.map((lane) => lane.length)
		);
	});

	it('saves and reopens separate orders', async () => {
		projectStore.applyProject(makeTurboSoundProject());
		const saved = FileExportService.serializeProject(projectStore.getCurrentProject());
		projectStore.applyProject(await FileImportService.reconstructFromJsonAsync(saved));
		expect(projectStore.songs.map((song) => song.sequence)).toEqual(
			makeTurboSoundProject().songs.map((song) => song.sequence)
		);
	});

	it('joins orders of different lengths and speeds on one row grid, and undoes it', () => {
		projectStore.applyProject(makeTurboSoundProject());
		const sequences = projectStore.cloneForHistory(projectStore.songs.map((s) => s.sequence));
		expect(projectStore.setPt3Mode(false)).toBe(true);
		expect(projectStore.independentOrders).toBe(false);
		const [first, second] = projectStore.patterns;
		expect(first.map((pattern) => pattern.length)).toEqual(
			second.map((pattern) => pattern.length)
		);
		expect(projectStore.patternOrder).toEqual([0, 1, 2, 3, 4, 5, 6, 5, 6]);
		expect(projectStore.loopPointId).toBe(5);
		expect(first[0].channels[0].rows[16].note).toEqual(
			makeTurboSoundProject().songs[0].patterns[0].channels[0].rows[8].note
		);
		expect(second[0].channels[0].rows[8].note).toEqual(
			makeTurboSoundProject().songs[1].patterns[0].channels[0].rows[8].note
		);

		undoRedoStore.undo();
		expect(projectStore.pt3Mode).toBe(true);
		expect(projectStore.songs.map((song) => song.sequence)).toEqual(sequences);
	});

	it('restores the order when an edit is not PT3-compatible', () => {
		projectStore.applyProject(makeTurboSoundProject());
		const before = projectStore.orderForSong(1).patternOrder;
		projectStore.setSongOrderField(1, 'patternOrder', [0, 77]);
		expect(
			projectStore.recordHistory(
				{ type: 'patternOrder.add', label: 'Missing', affectedDomains: ['songs'] },
				[
					projectStore.createSetDiff(
						['songs', 1, 'sequence', 'patternOrder'],
						before,
						[0, 77]
					)
				]
			)
		).toBeNull();
		expect(projectStore.orderForSong(1).patternOrder).toEqual(before);
	});
});
