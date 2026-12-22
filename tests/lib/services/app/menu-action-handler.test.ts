import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Project } from '@/lib/models/project';
import type { MenuActionContext } from '@/lib/services/app/menu-action-context';
import { createMenuActionHandler } from '@/lib/services/app/menu-action-handler';
import { loadDemoProject } from '@/lib/config/demo-songs';

vi.mock('@/lib/config/demo-songs', async (importOriginal) => ({
	...(await importOriginal<typeof import('@/lib/config/demo-songs')>()),
	loadDemoProject: vi.fn()
}));

function setup(current: Project, answer: boolean | undefined = false) {
	const state = { project: current };
	const open = vi.fn(async () => answer);
	const stop = vi.fn();
	const clearAutobackup = vi.fn(async () => undefined);
	const handleFileImport = vi.fn(async (): Promise<Project | null> => new Project('Imported'));
	const handleFileExport = vi.fn(async () => undefined);
	const context = {
		getPatternEditor: () => null,
		getCurrentProject: () => state.project,
		applyProject: (project: Project) => {
			state.project = project;
		},
		container: { audioService: { stop } },
		projectService: {
			resetProject: async () => new Project(),
			restoreChipProcessorsForSongs: async () => undefined
		},
		modals: { confirm: 'confirm' },
		open,
		handleFileImport,
		handleFileExport,
		clearAutobackup,
		resetPatternEditor: vi.fn(),
		syncChipProcessors: vi.fn()
	} as unknown as MenuActionContext;
	return {
		state,
		open,
		stop,
		clearAutobackup,
		handleFileImport,
		handleFileExport,
		run: createMenuActionHandler(context)
	};
}

describe('replacing the current project', () => {
	beforeEach(() => {
		vi.mocked(loadDemoProject).mockResolvedValue(new Project('Demo'));
	});

	const actions = ['new-project', 'open', 'import-module', 'open-demo:song.btp'];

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
