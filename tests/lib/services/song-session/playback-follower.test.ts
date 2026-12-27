import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PlaybackFollower } from '@/lib/services/song-session/playback-follower';

function setup() {
	const host = {
		orderIndex: 0,
		row: 0,
		playing: true,
		patternOnly: false,
		isPlaying: () => host.playing,
		isPatternOnly: () => host.patternOnly,
		restartPlayback: vi.fn()
	};
	return { host, follower: new PlaybackFollower(host) };
}

describe('PlaybackFollower', () => {
	beforeEach(() => void vi.useFakeTimers());
	afterEach(() => void vi.useRealTimers());

	it('moves the shown position on the next frame', () => {
		const { host, follower } = setup();

		follower.receive(5, 1);
		expect(host.row).toBe(0);
		vi.runAllTimers();

		expect([host.orderIndex, host.row]).toEqual([1, 5]);
	});

	it('moves only the row while one pattern loops', () => {
		const { host, follower } = setup();
		host.orderIndex = 3;
		host.patternOnly = true;

		follower.receive(5, 0);
		vi.runAllTimers();

		expect([host.orderIndex, host.row]).toEqual([3, 5]);
	});

	it('ignores late positions from before a jump', () => {
		const { host, follower } = setup();
		follower.receive(9, 0);

		follower.armAt(4, 2);
		follower.receive(10, 0);
		vi.runAllTimers();
		expect([host.orderIndex, host.row]).toEqual([4, 2]);

		follower.receive(3, 4);
		vi.runAllTimers();
		expect([host.orderIndex, host.row]).toEqual([4, 3]);
	});

	it('restarts once after several quick picks', () => {
		const { host, follower } = setup();

		follower.jumpTo(1, false);
		follower.jumpTo(2, false);
		expect(host.restartPlayback).not.toHaveBeenCalled();
		vi.runAllTimers();

		expect(host.restartPlayback).toHaveBeenCalledOnce();
	});

	it('restarts when the order moves without playback, and not when playback moved it', () => {
		const { host, follower } = setup();
		follower.receive(0, 1);
		vi.runAllTimers();

		follower.orderIndexChanged(1, true);
		vi.runAllTimers();
		expect(host.restartPlayback).not.toHaveBeenCalled();

		follower.orderIndexChanged(6, true);
		vi.runAllTimers();
		expect(host.restartPlayback).toHaveBeenCalledOnce();
	});

	it('does nothing after it is disposed', () => {
		const { host, follower } = setup();
		follower.receive(5, 1);
		follower.jumpTo(2, false);

		follower.dispose();
		vi.runAllTimers();

		expect(host.row).toBe(0);
		expect(host.restartPlayback).not.toHaveBeenCalled();
	});
});
