import { describe, it, expect, vi, beforeEach } from 'vitest';
import { ProjectService } from '../../../../src/lib/services/project/project-service';
import '../../../../src/lib/chips/registry';
import { Project } from '../../../../src/lib/models/project';
import { CommandDelayStyle } from '@/lib/models/command-delay-style';
import { Song } from '../../../../src/lib/models/song';
import type { Chip } from '../../../../src/lib/chips/types';
import type { AudioService } from '../../../../src/lib/services/audio/audio-service';

const DEFAULT_TABLE_COUNT = 1;
const DEFAULT_PATTERN_ORDER = [0];
const CHIP_TYPE_AY = 'ay';

describe('ProjectService', () => {
	let mockAudioService: AudioService;
	let projectService: ProjectService;

	const createMockChip = (): Chip => ({
		type: CHIP_TYPE_AY,
		name: 'AY-8910',
		wasmUrl: '',
		audioSlotKind: 'ayumi',
		processorMap: () => ({}) as any,
		schema: {
			chipType: CHIP_TYPE_AY,
			template: '',
			fields: {},
			globalFields: {},
			channelLabels: ['A', 'B', 'C']
		},
		createConverter: () => ({}) as any,
		createFormatter: () => ({}) as any,
		createRenderer: () => ({}) as any
	});

	beforeEach(() => {
		vi.clearAllMocks();
		mockAudioService = {
			clearChipProcessors: vi.fn(),
			addChipProcessor: vi.fn().mockResolvedValue(undefined)
		} as unknown as AudioService;

		projectService = new ProjectService(mockAudioService);
	});

	describe('createNewProject', () => {
		it('should create project with default values', () => {
			const project = projectService.createNewProject();

			expect(project).toBeInstanceOf(Project);
			expect(project.name).toBe('');
			expect(project.author).toBe('');
			expect(project.songs).toHaveLength(0);
			expect(project.patternOrder).toEqual(DEFAULT_PATTERN_ORDER);
			expect(project.tables).toHaveLength(DEFAULT_TABLE_COUNT);
		});

		it('should create independent project instances', () => {
			const project1 = projectService.createNewProject();
			const project2 = projectService.createNewProject();

			expect(project1).not.toBe(project2);
			expect(project1.songs).not.toBe(project2.songs);
			expect(project1.patternOrder).not.toBe(project2.patternOrder);
		});
	});

	describe('resetProject', () => {
		it('should clear chip processors before creating new project', async () => {
			await projectService.resetProject();

			expect(mockAudioService.clearChipProcessors).toHaveBeenCalledOnce();
		});

		it('should not add chip processor for empty project', async () => {
			await projectService.resetProject();

			expect(mockAudioService.addChipProcessor).not.toHaveBeenCalled();
		});

		it('should create new project with no songs', async () => {
			const project = await projectService.resetProject();

			expect(project).toBeInstanceOf(Project);
			expect(project.songs).toHaveLength(0);
		});
	});

	describe('createNewSong', () => {
		it('should create song with chip type', async () => {
			const mockChip = createMockChip();

			const song = await projectService.createNewSong(mockChip);

			expect(song).toBeInstanceOf(Song);
			expect(song.chipType).toBe(CHIP_TYPE_AY);
			expect(song.interruptFrequency).toBe(50);
		});

		it('should add chip processor when creating new song', async () => {
			const mockChip = createMockChip();

			await projectService.createNewSong(mockChip);

			expect(mockAudioService.addChipProcessor).toHaveBeenCalledOnce();
			expect(mockAudioService.addChipProcessor).toHaveBeenCalledWith(mockChip);
		});

		it('should share interrupt frequency with an existing song', async () => {
			const mockChip = createMockChip();
			const existing = new Song(mockChip.schema);
			existing.chipType = CHIP_TYPE_AY;
			existing.interruptFrequency = 60;

			const song = await projectService.createNewSong(mockChip, [existing]);

			expect(song.interruptFrequency).toBe(60);
		});

		it('copies the first song clock onto every song of that chip', () => {
			const first = new Song();
			first.chipType = 'ay';
			first.chipFrequency = 1_773_400;
			first.interruptFrequency = 50;
			const second = new Song();
			second.chipType = 'ay';
			second.chipFrequency = 2_000_000;
			second.interruptFrequency = 60;

			ProjectService.ensureChipSettingsConsistency([first, second]);

			expect(first.chipFrequency).toBe(1_773_400);
			expect(second.chipFrequency).toBe(1_773_400);
			expect(second.interruptFrequency).toBe(50);
		});

		it('keeps the clock of a chip apart from the same chip inside another one', async () => {
			const { AY_CHIP } = await import('../../../../src/lib/chips/ay');
			const { YM2203_CHIP } = await import('../../../../src/lib/chips/ym2203');
			const ym2203 = await projectService.createNewSong(YM2203_CHIP);
			const standalone = await projectService.createNewSong(AY_CHIP, [ym2203]);
			standalone.chipFrequency = 1_773_400;

			ProjectService.ensureChipSettingsConsistency([ym2203, standalone]);
			const added = await projectService.createNewSong(AY_CHIP, [ym2203, standalone]);

			expect(ym2203.part('ssg')!.chipFrequency).toBe(1_750_000);
			expect(standalone.chipFrequency).toBe(1_773_400);
			expect(added.chipFrequency).toBe(1_773_400);
		});

		it('should copy interrupt frequency from the first song onto every chip', () => {
			const ay = new Song();
			ay.chipType = 'ay';
			ay.interruptFrequency = 60;
			const nes = new Song();
			nes.chipType = 'nes';
			nes.interruptFrequency = 50;

			ProjectService.ensureChipSettingsConsistency([ay, nes]);

			expect(nes.interruptFrequency).toBe(60);
		});

		it('uses the Bitphase commands delay style in a new project', async () => {
			const song = await projectService.createNewSong(createMockChip());

			expect(song.commandDelayStyle).toBe(CommandDelayStyle.Bitphase);
		});

		it('takes the commands delay style of the project it is added to', async () => {
			const existing = new Song();
			existing.chipType = 'nes';

			const song = await projectService.createNewSong(createMockChip(), [existing]);

			expect(song.commandDelayStyle).toBe(CommandDelayStyle.VortexTracker);
		});

		it('should inherit defaultPatternLength from an existing song', async () => {
			const mockChip = createMockChip();
			const existing = new Song(mockChip.schema);
			existing.chipType = CHIP_TYPE_AY;
			existing.defaultPatternLength = 32;

			const song = await projectService.createNewSong(mockChip, [existing]);

			expect(song.defaultPatternLength).toBe(32);
		});

		it('should apply chip schema defaultTuningTable and defaultChipVariant to song', async () => {
			const defaultTuningTable = [1, 2, 3];
			const defaultChipVariant = 'YM';
			const mockChip = createMockChip();
			mockChip.schema = {
				...mockChip.schema,
				chipType: 'other',
				defaultTuningTable,
				defaultChipVariant
			};
			mockChip.type = 'other';

			const song = await projectService.createNewSong(mockChip);

			expect(song.tuningTable).toEqual(defaultTuningTable);
			expect(song.chipVariant).toBe(defaultChipVariant);
		});
	});

	describe('restoreChipProcessorsForSongs', () => {
		it('clears processors and adds one per song using chipType', async () => {
			await projectService.restoreChipProcessorsForSongs([
				{ chipType: 'ay' },
				{ chipType: 'nes' }
			]);

			expect(mockAudioService.clearChipProcessors).toHaveBeenCalledOnce();
			expect(mockAudioService.addChipProcessor).toHaveBeenCalledTimes(2);
		});

		it('falls back to AY when chipType is missing', async () => {
			const { AY_CHIP } = await import('../../../../src/lib/chips/ay');

			await projectService.restoreChipProcessorsForSongs([{}]);

			expect(mockAudioService.addChipProcessor).toHaveBeenCalledWith(AY_CHIP);
		});
	});
});
