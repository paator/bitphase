// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { SequenceClock } from '@/lib/services/playback/sequence-clock';
import {
	captureSharedAyRegisterFrames,
	type PsgExportModules
} from '@/lib/services/file/ay/psg-export';
import { MixerWorkletHarness } from '../helpers/mixer-worklet-harness';
import { makeTurboSoundProject } from '../helpers/turbosound-project';
import AyumiState from '../../public/ay/ayumi-state.js';
import AYAudioDriver from '../../public/ay/ay-audio-driver.js';
import AYChipRegisterState from '../../public/ay/ay-chip-register-state.js';
import TrackerPatternProcessor from '../../public/tracker/tracker-pattern-processor.js';
import VirtualChannelMixer from '../../public/ay/virtual-channel-mixer.js';

const modules = {
	AyumiState,
	AYAudioDriver,
	AYChipRegisterState,
	TrackerPatternProcessor,
	VirtualChannelMixer
} as unknown as PsgExportModules;

const project = makeTurboSoundProject();
const clocks = project.songs.map((song) => new SequenceClock(song.patterns, song.sequence!));

function expectLockstep(harness: MixerWorkletHarness, startTick: number, loopTicks = Infinity) {
	const lanes = [0, 1].map((chip) => harness.played.filter((tick) => tick.chipIndex === chip));
	expect(lanes[0].length).toBeGreaterThan(300);
	expect(lanes[1]).toHaveLength(lanes[0].length);
	for (let index = 0; index < harness.played.length; index += 2) {
		const pair = harness.played.slice(index, index + 2);
		expect(new Set(pair.map((tick) => tick.chipIndex)).size).toBe(2);
	}
	lanes.forEach((ticks, lane) => {
		const played = ticks.map(({ orderIndex, row }) => `${orderIndex}:${row}`);
		const expected = ticks.map((_, index) => {
			const { orderIndex, row } = clocks[lane].rowAt(startTick + (index % loopTicks))!;
			return `${orderIndex}:${row}`;
		});
		expect(played).toEqual(expected);
	});
}

describe('TurboSound playback with separate orders', () => {
	it.each([
		['fast', [1, 1]],
		['slow first AY', [300, 1]],
		['slow second AY', [1, 300]]
	])('keeps both AYs in step with %s pattern delivery', async (_name, delays) => {
		const harness = await MixerWorkletHarness.create(project, delays);
		harness.play(clocks.map((clock) => clock.rowAt(0)!));
		harness.run(6500);
		expectLockstep(harness, 0);
	});

	it('starts both AYs at the same moment of the song', async () => {
		const harness = await MixerWorkletHarness.create(project, [1, 40]);
		const startTick = clocks[0].tickAt(0, 35);
		harness.play(clocks.map((clock) => clock.rowAt(startTick)!));
		harness.run(3000);
		expectLockstep(harness, startTick);
	});

	it('repeats the same stretch on both AYs when playing one pattern', async () => {
		const harness = await MixerWorkletHarness.create(project, [1, 1]);
		const loopTicks = clocks[0].patternTicks(1);
		const startTick = clocks[0].tickAt(1, 0);
		harness.play(
			clocks.map((clock) => clock.rowAt(startTick)!),
			loopTicks
		);
		harness.run(5000);
		expectLockstep(harness, startTick, loopTicks);
	});

	it('captures each AY for the whole combined loop', async () => {
		const captures = await captureSharedAyRegisterFrames(project, [0, 1], { modules });
		for (const [lane, capture] of captures.entries()) {
			expect(capture.frames).toHaveLength(768);
			expect(capture.loopFrame).toBe(512);
			expect(capture.orderIndices).toEqual(
				capture.frames.map((_, tick) => clocks[lane].rowAt(tick)!.orderIndex)
			);
		}
	});
});
