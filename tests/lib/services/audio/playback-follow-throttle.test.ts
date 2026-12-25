import { describe, expect, it } from 'vitest';
import { PlaybackFollowThrottle } from '../../../../src/lib/services/audio/playback-follow-throttle';

const FRAME_MS = 1000 / 60;

function appliedRows(rowMs: number, durationMs: number): number[] {
	const throttle = new PlaybackFollowThrottle();
	const applied: number[] = [];
	let shownRow = -1;
	for (let now = 0; now < durationMs; now += FRAME_MS) {
		const row = Math.floor(now / rowMs);
		if (row === shownRow || !throttle.tryApply(now)) continue;
		shownRow = row;
		applied.push(row);
	}
	return applied;
}

describe('PlaybackFollowThrottle', () => {
	it('shows every row at normal speed', () => {
		const rows = appliedRows(80, 2000);
		expect(rows).toEqual(rows.map((_, index) => index));
		expect(rows).toHaveLength(25);
	});

	it('shows about 30 rows per second when a row lasts one tick', () => {
		const rows = appliedRows(20, 2000);
		expect(rows.length).toBeGreaterThanOrEqual(55);
		expect(rows.length).toBeLessThanOrEqual(61);
	});

	it('shows the first row after a reset at once', () => {
		const throttle = new PlaybackFollowThrottle();
		expect(throttle.tryApply(100)).toBe(true);
		expect(throttle.tryApply(110)).toBe(false);
		throttle.reset();
		expect(throttle.tryApply(111)).toBe(true);
	});
});
