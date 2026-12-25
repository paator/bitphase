export const PLAYBACK_FOLLOW_MIN_INTERVAL_MS = 30;

export class PlaybackFollowThrottle {
	private lastAppliedAt = Number.NEGATIVE_INFINITY;

	tryApply(now: number): boolean {
		if (now - this.lastAppliedAt < PLAYBACK_FOLLOW_MIN_INTERVAL_MS) return false;
		this.lastAppliedAt = now;
		return true;
	}

	reset(): void {
		this.lastAppliedAt = Number.NEGATIVE_INFINITY;
	}
}
