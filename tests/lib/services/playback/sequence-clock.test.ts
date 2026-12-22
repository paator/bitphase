import { describe, expect, it } from 'vitest';
import { AY_CHIP_SCHEMA } from '@/lib/chips/ay/schema';
import { Effect, EffectType, Pattern } from '@/lib/models/song';
import { planIndependentPlayback } from '@/lib/services/playback/project-sequences';
import {
	SequenceClock,
	alignSequencePosition,
	combineSequenceLoops
} from '@/lib/services/playback/sequence-clock';
import { makeTurboSoundProject } from '../../../helpers/turbosound-project';

function clocks(): SequenceClock[] {
	return makeTurboSoundProject().songs.map(
		(song) => new SequenceClock(song.patterns, song.sequence!)
	);
}

describe('SequenceClock', () => {
	it('times each order from its own pattern lengths and speed', () => {
		const [first, second] = clocks();
		expect(first.firstPassTicks).toBe(64 * 4 * 2 + 32 * 4 * 2);
		expect(second.firstPassTicks).toBe(128 * 2 + 32 * 2 * 4);
		expect(first.patternTicks(0)).toBe(second.patternTicks(0));
		expect(first.loopStartTick).toBe(512);
		expect(second.loopStartTick).toBe(256);
	});

	it('finds the position on the other AY that plays at the same time', () => {
		const [first, second] = clocks();
		expect(alignSequencePosition(first, second, { orderIndex: 0, row: 35 })).toEqual({
			orderIndex: 0,
			row: 70
		});
		expect(alignSequencePosition(first, second, { orderIndex: 1, row: 0 })).toEqual({
			orderIndex: 1,
			row: 0
		});
		expect(alignSequencePosition(first, second, { orderIndex: 3, row: 16 })).toEqual({
			orderIndex: 4,
			row: 0
		});
	});

	it('starts the repeating part after the first pass when the speed carries over', () => {
		const patterns = [0, 1].map((id) => new Pattern(id, 4, AY_CHIP_SCHEMA));
		patterns[1].channels[0].rows[3].effects = [new Effect(EffectType.Speed, 0, 6)];
		const clock = new SequenceClock(patterns, {
			patternOrder: [0, 1],
			loopPointId: 0,
			initialSpeed: 3
		});
		expect(clock.firstPassTicks).toBe(7 * 3 + 6);
		expect(clock.loopStartTick).toBe(clock.firstPassTicks);
		expect(clock.loopTicks).toBe(8 * 6);
	});

	it('combines loops of different lengths', () => {
		expect(combineSequenceLoops(clocks())).toEqual({ startTick: 512, ticks: 256, exact: true });
	});

	it('plans independent playback only when a song has its own order', () => {
		const project = makeTurboSoundProject();
		expect(planIndependentPlayback(project, [0, 1])).toEqual({
			loopStartTick: 512,
			loopTicks: 256,
			firstPassTicks: 768,
			isExactLoop: true
		});
		for (const song of project.songs) song.sequence = undefined;
		expect(planIndependentPlayback(project, [0, 1])).toBeNull();
	});
});
