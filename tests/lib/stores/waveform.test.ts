import { describe, expect, it } from 'vitest';
import { waveformStore } from '@/lib/stores/waveform.svelte';

describe('WaveformStore', () => {
	it('keeps waveforms with the chip that sent them when earlier chips are silent', () => {
		waveformStore.clear();
		waveformStore.setChannels(
			1,
			Array.from({ length: 3 }, () => new Float32Array(512).fill(0.5))
		);

		expect(waveformStore.getChannels(0)).toEqual([]);
		expect(waveformStore.getChannels(1)).toHaveLength(3);
		expect(waveformStore.getChannels(1).every((channel) => channel.at(-1) === 0.5)).toBe(true);
	});

	it('returns samples from oldest to newest', () => {
		waveformStore.clear();
		for (const level of [1, 2, 3, 4]) {
			waveformStore.setChannels(0, [new Float32Array(512).fill(level)]);
		}

		const [channel] = waveformStore.getChannels(0);
		expect([channel[0], channel[512], channel[1024]]).toEqual([2, 3, 4]);
	});

	it('stores editor channel levels independently of hardware waveform peaks', () => {
		waveformStore.clear();
		waveformStore.setChannelLevels(0, [0.2, 0.8, 0, 1.5, -0.1]);

		expect(waveformStore.getChannelLevels(0)).toEqual([0.2, 0.8, 0, 1, 0]);
	});
});
