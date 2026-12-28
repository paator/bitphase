export interface LoopFramePosition {
	currentPatternOrderIndex: number;
	currentRow: number;
}

export class LoopFrameFinder {
	private readonly frameByPosition = new Map<string, number>();

	findRepeat(
		{ currentPatternOrderIndex, currentRow }: LoopFramePosition,
		frame: number
	): number | undefined {
		const position = `${currentPatternOrderIndex}:${currentRow}`;
		const firstFrame = this.frameByPosition.get(position);
		if (firstFrame === undefined) this.frameByPosition.set(position, frame);
		return firstFrame;
	}
}

export function resolveLoopFrame(
	orderIndices: readonly number[],
	loopPointId: number,
	patternOrderLength: number,
	songEnded: boolean
): number | null {
	if (songEnded) return null;
	if (orderIndices.length === 0 || loopPointId < 0 || loopPointId >= patternOrderLength) {
		return 0;
	}
	const index = orderIndices.findIndex((orderIndex) => orderIndex === loopPointId);
	return index >= 0 ? index : 0;
}
