import { describe, expect, it, vi } from 'vitest';
import {
	transportPause,
	transportPlayFromCursor,
	transportPlayFromPosition,
	transportPlayPattern,
	transportTogglePlayback,
	type SongTransportTarget
} from '@/lib/services/audio/song-transport';

function target(overrides: Partial<SongTransportTarget> = {}): SongTransportTarget & {
	calls: string[];
} {
	const calls: string[] = [];
	const base: SongTransportTarget = {
		audioReady: true,
		hasPattern: true,
		playing: false,
		orderIndex: 2,
		row: 4,
		stop: () => calls.push('stop'),
		playFromRow: (row, orderIndex) => calls.push(`play:${orderIndex}:${row}`),
		initPlayback: () => calls.push('init'),
		initPlayPattern: () => calls.push('init-pattern'),
		fallbackSpeed: () => 3,
		buildCarry: () => ({}),
		follow: {
			armAt: (orderIndex, row) => calls.push(`arm:${orderIndex}:${row}`),
			discardPending: () => calls.push('discard'),
			cancelSeek: () => calls.push('cancel-seek'),
			clearGate: () => calls.push('clear-gate')
		},
		playPatternBacktrackOrderIndex: () => 5,
		markPlaying: () => calls.push('mark')
	};
	return { ...base, ...overrides, calls, follow: overrides.follow ?? base.follow };
}

describe('song transport', () => {
	it('arms the editor follow state before starting from a position', () => {
		const playback = target();
		playback.follow = {
			...playback.follow,
			armAt: (orderIndex, row) => {
				playback.calls.push(`arm:${orderIndex}:${row}`);
				playback.orderIndex = orderIndex;
				playback.row = row;
			}
		};
		transportPlayFromPosition(playback, 1, 8);
		expect(playback.calls).toEqual(['arm:1:8', 'init', 'discard', 'mark', 'play:1:8']);
	});

	it('stops a running transport before arming a new position', () => {
		const playback = target({ playing: true });
		transportPlayFromPosition(playback, 0, 0);
		expect(playback.calls[0]).toBe('arm:0:0');
		expect(playback.calls[1]).toBe('stop');
	});

	it('starts toggle playback from row 0 of the current order', () => {
		const playback = target();
		transportTogglePlayback(playback);
		expect(playback.calls).toEqual(['init', 'discard', 'mark', 'play:2:0']);
	});

	it('leaves a running transport alone on toggle', () => {
		const playback = target({ playing: true });
		transportTogglePlayback(playback);
		expect(playback.calls).toEqual([]);
	});

	it('plays one pattern from the top and clears the order gate', () => {
		const playback = target();
		transportPlayPattern(playback);
		expect(playback.calls).toEqual(['init-pattern', 'discard', 'clear-gate', 'mark', 'play:0:0']);
	});

	it('pauses by cancelling seek, stopping audio, and clearing the gate', () => {
		const playback = target();
		transportPause(playback);
		expect(playback.calls).toEqual(['cancel-seek', 'stop', 'clear-gate']);
	});

	it('does not start when the audio node is missing', () => {
		const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
		const playback = target({ audioReady: false });
		expect(transportPlayFromCursor(playback)).toBe(false);
		expect(playback.calls).toEqual([]);
		warn.mockRestore();
	});

	it('does not mark playback when the order has no pattern', () => {
		const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
		const playback = target({ hasPattern: false });
		expect(transportTogglePlayback(playback)).toBe(false);
		expect(playback.calls).toEqual([]);
		warn.mockRestore();
	});
});
