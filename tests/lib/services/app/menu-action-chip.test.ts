import { describe, expect, it, vi } from 'vitest';
import { newSongAction } from '@/lib/config/app-menu';
import type { Song } from '@/lib/models/song';
import type { AudioService } from '@/lib/services/audio/audio-service';
import type { MenuActionContext } from '@/lib/services/app/menu-action-context';
import { createMenuActionHandler } from '@/lib/services/app/menu-action-handler';
import { ProjectService } from '@/lib/services/project/project-service';
import { addSong, makeYm2203Project, makeYm2203Songs } from '../../../helpers/ym2203-project';

function setup(songs: Song[], activeSongIndex = 0) {
	const project = makeYm2203Project([...songs]);
	const open = vi.fn(async () => true);
	const setActiveSongIndex = vi.fn();
	const addChipProcessor = vi.fn(async () => {});
	const audioService = { stop: vi.fn(), addChipProcessor } as unknown as AudioService;
	const context = {
		getPatternEditor: () => null,
		getCurrentProject: () => project,
		getSongsLength: () => project.songs.length,
		getActiveSongIndex: () => activeSongIndex,
		setActiveSongIndex,
		addSong: (song: Song) => project.songs.push(song),
		removeSong: (index: number) => project.songs.splice(index, 1),
		container: { audioService },
		projectService: new ProjectService(audioService),
		modals: { confirm: 'confirm' },
		open,
		resetPatternEditor: vi.fn()
	} as unknown as MenuActionContext;
	const run = createMenuActionHandler(context);
	return { project, open, addChipProcessor, setActiveSongIndex, run };
}

describe('YM2203 in the chip menu', () => {
	it('is added as one chip with an FM and an SSG part', async () => {
		const { project, addChipProcessor, run } = setup([]);
		await run({ action: newSongAction('ym2203') });
		expect(project.songs).toHaveLength(1);
		expect(project.songs[0]!.parts!.map(({ role }) => role)).toEqual(['fm', 'ssg']);
		expect(addChipProcessor).toHaveBeenCalledOnce();
	});

	it('is removed as one chip and keeps the rest', async () => {
		const songs = await addSong('ay', await makeYm2203Songs(2));
		const { project, open, setActiveSongIndex, run } = setup(songs, 2);
		await run({ action: 'remove-song', songIndex: 1 });
		expect(open).toHaveBeenCalledWith('confirm', {
			message: 'Remove chip (2) with its patterns? This cannot be undone.'
		});
		expect(project.songs).toEqual([songs[0], songs[2]]);
		expect(setActiveSongIndex).toHaveBeenCalledWith(1);
	});
});
