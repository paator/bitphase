export type SharedPlaybackSlot = {
	chipIndex?: number;
	getLeaderPatternRowCount?: () => number;
	runSharedPlaybackQuantum: () => void;
	onPatternOrderAdvanced?: (needsChange: boolean) => void;
};

export function sortPlaySlotsForQuantum<T extends SharedPlaybackSlot>(playSlots: readonly T[]): T[];

export function leaderPatternLengthFromSlots(slots: readonly SharedPlaybackSlot[]): number;

export function runSharedTimelineQuantum(
	playSlots: readonly SharedPlaybackSlot[],
	allSlots: readonly SharedPlaybackSlot[],
	timeline: { advancePosition: (leaderLength: number) => boolean },
	leaderLength: number
): boolean;
