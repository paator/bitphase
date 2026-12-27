import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Project } from '@/lib/models/project';
import type { MenuActionContext } from '@/lib/services/app/menu-action-context';
import { createMenuActionHandler } from '@/lib/services/app/menu-action-handler';
import { loadDemoProject } from '@/lib/config/demo-songs';
import { projectOpeningStore } from '@/lib/stores/project-opening.svelte';

vi.mock('@/lib/config/demo-songs', async (importOriginal) => ({
	...(await importOriginal<typeof import('@/lib/config/demo-songs')>()),
	loadDemoProject: vi.fn()
}));

function setup(current: Project, answer: boolean | undefined = false) {
	const state = { project: current };
	const open = vi.fn(async () => answer);
	const stop = vi.fn();
	const updateTables = vi.fn();
	const updateInstruments = vi.fn();
	const syncChipProcessors = vi.fn();
	const restoreChipProcessorsForSongs = vi.fn(async (_songs: unknown) => undefined);
	const readPreservedBackup = vi.fn(async (): Promise<Project | null> => new Project('Earlier'));
	const clearAutobackup = vi.fn(async () => undefined);
	const handleFileImport = vi.fn(
		async (_action: string, _onFilePicked?: () => void): Promise<Project | null> =>
			new Project('Imported')
	);
	const handleFileExport = vi.fn(async () => true);
	const playback = {
		togglePlayback: vi.fn(),
		playFromCursor: vi.fn(),
		playPattern: vi.fn(),
		moveToBeginning: vi.fn()
	};
	const context = {
		playback,
		getPatternEditor: () => null,
		getCurrentProject: () => state.project,
		applyProject: (project: Project) => {
			state.project = project;
		},
		container: { audioService: { stop, updateTables, updateInstruments } },
		projectService: {
			resetProject: async () => new Project(),
			restoreChipProcessorsForSongs
		},
		modals: { confirm: 'confirm', message: 'message' },
		open,
		handleFileImport,
		handleFileExport,
		clearAutobackup,
		readPreservedBackup,
		resetPatternEditor: vi.fn(),
		syncChipProcessors
	} as unknown as MenuActionContext;
	return {
		playback,
		state,
		open,
		stop,
		clearAutobackup,
		handleFileImport,
		handleFileExport,
		updateTables,
		updateInstruments,
		syncChipProcessors,
		restoreChipProcessorsForSongs,
		readPreservedBackup,
		run: createMenuActionHandler(context)
	};
}

describe('replacing the current project', () => {
	beforeEach(() => {
		vi.mocked(loadDemoProject).mockResolvedValue(new Project('Demo'));
	});

	const actions = [
		'new-project',
		'open',
		'import-module',
		'open-any',
		'open-demo:song.btp',
		'recover-session'
	];

	it.each(actions)('keeps unsaved work when %s is cancelled', async (action) => {
		const work = new Project('Work');
		const session = setup(work, undefined);

		await session.run({ action });

		expect(session.open).toHaveBeenCalledOnce();
		expect(session.state.project).toBe(work);
		expect(session.stop).not.toHaveBeenCalled();
		expect(session.clearAutobackup).not.toHaveBeenCalled();
	});

	it.each(actions)('replaces unsaved work when %s is confirmed', async (action) => {
		const session = setup(new Project('Work'), true);

		await session.run({ action });

		expect(session.open).toHaveBeenCalledOnce();
		expect(session.state.project.name).not.toBe('Work');
	});

	it.each(actions)('does not ask for a blank project on %s', async (action) => {
		const session = setup(new Project());

		await session.run({ action });

		expect(session.open).not.toHaveBeenCalled();
	});

	it('does not ask when no file was picked', async () => {
		const session = setup(new Project('Work'));
		session.handleFileImport.mockResolvedValue(null);

		await session.run({ action: 'open' });

		expect(session.open).not.toHaveBeenCalled();
	});

	it('does not ask after opening a file until it is edited', async () => {
		const session = setup(new Project());
		await session.run({ action: 'open' });
		await session.run({ action: 'open' });
		expect(session.open).not.toHaveBeenCalled();

		session.state.project.name = 'Edited';
		await session.run({ action: 'open' });
		expect(session.open).toHaveBeenCalledOnce();
	});

	it('does not ask after saving until the project is edited again', async () => {
		const session = setup(new Project('Work'));
		await session.run({ action: 'save' });
		session.state.project.author = 'Edited';
		await session.run({ action: 'new-project' });
		expect(session.open).toHaveBeenCalledOnce();

		await session.run({ action: 'save' });
		await session.run({ action: 'new-project' });
		expect(session.open).toHaveBeenCalledOnce();
		expect(session.state.project.name).toBe('');
	});

	it('still asks when the save dialog was cancelled', async () => {
		const session = setup(new Project('Work'));
		session.handleFileExport.mockResolvedValue(false);

		await session.run({ action: 'save' });
		await session.run({ action: 'new-project' });

		expect(session.open).toHaveBeenCalledOnce();
	});

	it('still asks when saving failed', async () => {
		const session = setup(new Project('Work'));
		session.handleFileExport.mockRejectedValue(new Error('failed'));
		const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);

		await session.run({ action: 'save' });
		await session.run({ action: 'new-project' });

		expect(session.open).toHaveBeenCalledOnce();
		log.mockRestore();
	});
});

describe('opening a project that fails', () => {
	beforeEach(() => {
		vi.spyOn(console, 'error').mockImplementation(() => undefined);
	});

	afterEach(() => {
		vi.restoreAllMocks();
	});

	function expectOnlyMessage(session: ReturnType<typeof setup>, text: string) {
		expect(session.open).toHaveBeenCalledOnce();
		expect(session.open).toHaveBeenCalledWith('message', {
			title: 'Could not open',
			message: expect.stringContaining(text)
		});
	}

	it.each([
		{ action: 'open', text: 'This file could not be read' },
		{ action: 'import-module', text: 'Unknown format. Your current project' },
		{ action: 'open-any', text: 'could not be opened. Unknown format. Your current' }
	])('explains a file that cannot be read on $action', async ({ action, text }) => {
		const work = new Project('Work');
		const session = setup(work);
		session.handleFileImport.mockRejectedValue(new Error('Unknown format'));

		await session.run({ action });

		expectOnlyMessage(session, text);
		expect(session.state.project).toBe(work);
		expect(session.stop).not.toHaveBeenCalled();
	});

	it('explains a demo that cannot be loaded', async () => {
		vi.mocked(loadDemoProject).mockRejectedValue(new Error('404'));
		const session = setup(new Project('Work'));

		await session.run({ action: 'open-demo:song.btp' });

		expectOnlyMessage(session, 'This demo song could not be loaded');
	});

	it('explains an earlier session that cannot be read', async () => {
		const session = setup(new Project('Work'));
		session.readPreservedBackup.mockRejectedValue(new Error('corrupt'));

		await session.run({ action: 'recover-session' });

		expectOnlyMessage(session, 'Its backup is still kept');
	});

	it('brings back the current audio when the new audio fails', async () => {
		const work = new Project('Work');
		const session = setup(work, true);
		session.restoreChipProcessorsForSongs.mockRejectedValueOnce(new Error('missing wasm'));

		await session.run({ action: 'open' });

		expect(session.restoreChipProcessorsForSongs).toHaveBeenCalledTimes(2);
		expect(session.restoreChipProcessorsForSongs).toHaveBeenLastCalledWith(work.songs);
		expect(session.updateTables).toHaveBeenCalledWith(work.tables);
		expect(session.updateInstruments).toHaveBeenCalledWith(work.instruments);
		expect(session.syncChipProcessors).toHaveBeenCalled();
		expect(session.state.project).toBe(work);
		expect(session.open).toHaveBeenLastCalledWith('message', expect.anything());
	});
});

describe('recovering the previous session', () => {
	it('opens the kept backup and still treats it as unsaved', async () => {
		const session = setup(new Project());

		await session.run({ action: 'recover-session' });
		expect(session.state.project.name).toBe('Earlier');
		expect(session.open).not.toHaveBeenCalled();

		await session.run({ action: 'new-project' });
		expect(session.open).toHaveBeenCalledOnce();
		expect(session.state.project.name).toBe('Earlier');
	});
});

describe('playback commands', () => {
	it('plays from the beginning without a pattern editor on screen', async () => {
		const session = setup(new Project('Work'));

		await session.run({ action: 'playFromBeginning' });

		expect(session.playback.moveToBeginning).toHaveBeenCalledOnce();
		expect(session.playback.togglePlayback).toHaveBeenCalledOnce();
	});
});

describe('showing that a project is opening', () => {
	it('lasts from picking a demo until its sound is ready', async () => {
		const action = 'open-demo:song.btp';
		vi.mocked(loadDemoProject).mockImplementation(async () => {
			expect(projectOpeningStore.action).toBe(action);
			return new Project('Demo');
		});
		const session = setup(new Project());
		session.restoreChipProcessorsForSongs.mockImplementation(async () => {
			expect(projectOpeningStore.action).toBe(action);
			return undefined;
		});

		await session.run({ action });

		expect(session.restoreChipProcessorsForSongs).toHaveBeenCalledOnce();
		expect(session.state.project.name).toBe('Demo');
		expect(projectOpeningStore.action).toBeNull();
	});

	it('starts for a file only once the file is picked, and ends before an error is shown', async () => {
		const session = setup(new Project('Work'));
		session.handleFileImport.mockImplementation(async (action, onFilePicked) => {
			expect(projectOpeningStore.action).toBeNull();
			onFilePicked?.();
			expect(projectOpeningStore.action).toBe(action);
			throw new Error('Unknown format');
		});
		session.open.mockImplementation(async () => {
			expect(projectOpeningStore.action).toBeNull();
			return undefined;
		});

		await session.run({ action: 'open-any' });

		expect(session.open).toHaveBeenCalledOnce();
		expect(projectOpeningStore.action).toBeNull();
	});
});
