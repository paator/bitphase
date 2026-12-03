import { beforeEach, describe, expect, it } from 'vitest';
import { playbackToneDebugStore } from '@/lib/stores/playback-tone-debug.svelte';
import { readPlaybackDebugValue } from '@/lib/chips/base/playback-debug';

describe('playbackToneDebugStore', () => {
	beforeEach(() => {
		playbackToneDebugStore.clear();
	});

	it('pads missing chips with empty state', () => {
		playbackToneDebugStore.setChipPlaybackDebug(1, {
			series: { tone: [100] },
			channelInstrumentIndex: [0],
			registers: [1, 2]
		});

		const [first, second] = playbackToneDebugStore.allChipPlaybackDebug;
		expect(first).toEqual({ series: {}, channelInstrumentIndex: [], registers: [] });
		expect(readPlaybackDebugValue(second, 'tone', 0)).toBe(100);
	});

	it('merges partial updates into existing series', () => {
		playbackToneDebugStore.setChipPlaybackDebug(0, {
			series: { tone: [100], sweep: [0.1] },
			channelInstrumentIndex: [0],
			registers: [7]
		});
		playbackToneDebugStore.updateChipPlaybackDebug(0, {
			series: { sweep: [0.9] },
			channelInstrumentIndex: [3]
		});

		const state = playbackToneDebugStore.allChipPlaybackDebug[0];
		expect(readPlaybackDebugValue(state, 'tone', 0)).toBe(100);
		expect(readPlaybackDebugValue(state, 'sweep', 0)).toBe(0.9);
		expect(state?.channelInstrumentIndex).toEqual([3]);
		expect(state?.registers).toEqual([7]);
	});

	it('reads missing series and channels as null', () => {
		expect(readPlaybackDebugValue(undefined, 'tone', 0)).toBeNull();
		playbackToneDebugStore.setChipPlaybackDebug(0, {
			series: { tone: [] },
			channelInstrumentIndex: [],
			registers: []
		});
		expect(
			readPlaybackDebugValue(playbackToneDebugStore.allChipPlaybackDebug[0], 'tone', 2)
		).toBeNull();
	});
});
