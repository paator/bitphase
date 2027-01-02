import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getChipByType } from '@/lib/chips/registry';
import type { ChipProcessor } from '@/lib/chips/base/processor';
import type { AudioService } from '@/lib/services/audio/audio-service';
import type { Project } from '@/lib/models/project';
import { SongSession } from '@/lib/services/song-session/song-session.svelte';
import {
	channelScopeGroups,
	toggleScopeChannelMute
} from '@/lib/services/song-session/hardware-channels';
import { channelMuteStore } from '@/lib/stores/channel-mute.svelte';
import { playbackStore } from '@/lib/stores/playback.svelte';
import { projectStore } from '@/lib/stores/project.svelte';
import { makeTurboSoundProject } from '../../../helpers/turbosound-project';

function makeProcessor(): ChipProcessor {
	const processor: ChipProcessor = new Proxy({} as Record<string, unknown>, {
		get(target, key: string) {
			if (key === 'chip') return getChipByType('ay');
			if (key === 'slots') return [{ processor, settingsScope: 'ay' }];
			if (key === 'isAudioNodeAvailable') return () => true;
			return (target[key] ??= vi.fn());
		}
	}) as unknown as ChipProcessor;
	return processor;
}

describe('SongSession', () => {
	let session: SongSession;
	let chips: ChipProcessor[];
	let audio: { playing: boolean; playFromRow: ReturnType<typeof vi.fn> };

	function open(project: Project): void {
		chips = project.songs.map(makeProcessor);
		const state = {
			playing: false,
			chipProcessors: chips,
			getPlayPatternId: () => null,
			updateOrder: vi.fn(),
			playFromRow: vi.fn(() => {
				state.playing = playbackStore.isPlaying = true;
			}),
			stop: vi.fn(() => {
				state.playing = playbackStore.isPlaying = false;
			})
		};
		audio = state;
		projectStore.applyProject(project);
		session = new SongSession(state as unknown as AudioService);
		session.syncChipProcessors();
	}

	function shared(): Project {
		const project = makeTurboSoundProject();
		project.songs = [project.songs[0]];
		project.songs[0].sequence = undefined;
		return project;
	}

	beforeEach(() => {
		playbackStore.isPlaying = false;
		channelMuteStore.clear();
	});

	afterEach(() => {
		playbackStore.isPlaying = false;
	});

	it('accepts the first playback update after replacing a project with a pinned order', () => {
		open(shared());
		session.setOrderIndex(0, 3);
		session.jumpToOrder(0, 3);
		projectStore.applyProject(shared());
		session.reset();
		session.playFromCursor();
		const follower = session['follower'](0);
		follower.receive(1, 0);
		follower.applyPending();
		expect(session.row(0)).toBe(1);
	});

	it('keeps independent columns and scroll offsets until the editor resets', () => {
		open(makeTurboSoundProject());
		session.setColumn(0, 7);
		session.phoneScroll.set(0, 80);
		session.setColumn(1, 4);
		expect(session.column(0)).toBe(7);
		expect(session.column(1)).toBe(4);
		const revision = session.editorRevision;
		session.reset();
		expect(session.column(0)).toBe(0);
		expect(session.column(1)).toBe(0);
		expect(session.phoneScroll.size).toBe(0);
		expect(session.editorRevision).not.toBe(revision);
	});

	it('only publishes a new processor array when a chip changes', () => {
		open(shared());
		const previous = session.chipProcessors;
		session.syncChipProcessors();
		expect(session.chipProcessors).toBe(previous);
		chips[0] = makeProcessor();
		session.syncChipProcessors();
		expect(session.chipProcessors).not.toBe(previous);
		expect(session.chipProcessors[0]).toBe(chips[0]);
	});

	it('plays from the cursor without any editor on screen', () => {
		open(shared());
		session.setOrderIndex(0, 2);
		session.setRow(0, 5);

		session.playFromCursor();

		expect(audio.playFromRow.mock.calls[0].slice(0, 2)).toEqual([5, 2]);
	});

	it('moves playback to another position', () => {
		open(shared());
		session.playFromCursor();

		session.playFromPosition(3, 1);

		expect(audio.playFromRow).toHaveBeenCalledTimes(2);
		expect(audio.playFromRow.mock.calls[1].slice(0, 2)).toEqual([1, 3]);
		expect([session.orderIndex(0), session.row(0)]).toEqual([3, 1]);
	});

	it.each([true, false])('plays from the beginning only once (while playing: %s)', (playing) => {
		vi.useFakeTimers();
		open(shared());
		session.playFromPosition(3, 1);
		if (!playing) session.stop();
		session['followPositions']();

		session.stop();
		session.moveToBeginning();
		session.togglePlayback();
		session['followPositions']();
		vi.runAllTimers();
		vi.useRealTimers();

		expect(audio.playFromRow).toHaveBeenCalledTimes(2);
		expect(audio.playFromRow.mock.calls[1].slice(0, 2)).toEqual([0, 0]);
	});

	it('starts each separate order at the same moment', () => {
		open(makeTurboSoundProject());
		session.activeSongIndex = 1;

		session.playFromPosition(1, 0);

		const { getPositionForChip } = audio.playFromRow.mock.calls[0][3];
		expect(getPositionForChip(1)).toMatchObject({ orderIndex: 1, row: 0 });
		expect(getPositionForChip(0)).toMatchObject({ orderIndex: 1, row: 0 });
	});

	it('mutes the channel behind a scope, counting across chips', () => {
		open(makeTurboSoundProject());

		toggleScopeChannelMute(session.chipProcessors, 4);

		const muted = channelScopeGroups(session.chipProcessors).map(({ channels }) =>
			channels.map((channel) => channel.muted)
		);
		expect(muted).toEqual([
			[false, false, false],
			[false, true, false]
		]);
		expect(chips[1].setChannelMute).toHaveBeenCalledWith(1, true);
	});
});
