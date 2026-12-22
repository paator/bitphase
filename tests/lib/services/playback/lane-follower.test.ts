import { describe, expect, it, vi } from 'vitest';
import { LaneFollower } from '@/lib/services/playback/lane-follower';
import { SequenceClock, alignSequencePosition } from '@/lib/services/playback/sequence-clock';
import { makeTurboSoundProject } from '../../../helpers/turbosound-project';

const at = (orderIndex: number, row: number) => ({ orderIndex, row });

function makeAlign(leader: number) {
	const clocks = makeTurboSoundProject().songs.map(
		(song) => new SequenceClock(song.patterns, song.sequence!)
	);
	return (lane: number, origin: ReturnType<typeof at>) =>
		alignSequencePosition(clocks[leader]!, clocks[lane]!, origin);
}

describe('LaneFollower', () => {
	it('moves the other AY to the same moment despite other speeds and lengths', () => {
		const follower = new LaneFollower();
		follower.remember([at(0, 0), at(0, 0)]);
		expect(follower.follow(0, [at(1, 0), at(0, 0)], makeAlign(0))).toEqual([
			at(1, 0),
			at(1, 0)
		]);
		expect(follower.follow(0, [at(1, 16), at(1, 0)], makeAlign(0))).toEqual([
			at(1, 16),
			at(2, 0)
		]);
	});

	it('follows from whichever AY moved', () => {
		const follower = new LaneFollower();
		follower.remember([at(0, 0), at(0, 0)]);
		expect(follower.follow(1, [at(0, 0), at(2, 0)], makeAlign(1))).toEqual([
			at(1, 16),
			at(2, 0)
		]);
	});

	it('shows the loop of an AY whose song has ended', () => {
		const follower = new LaneFollower();
		follower.remember([at(0, 0), at(0, 0)]);
		const [, second] = follower.follow(0, [at(3, 0), at(0, 0)], makeAlign(0));
		expect(second).toEqual(at(3, 0));
	});

	it('does not move anything when only the active AY changes', () => {
		const follower = new LaneFollower();
		const align = vi.fn();
		const positions = [at(1, 3), at(1, 6)];
		follower.remember(positions);
		expect(follower.follow(1, positions, align)).toBe(positions);
		expect(align).not.toHaveBeenCalled();
	});
});
