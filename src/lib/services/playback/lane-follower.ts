import type { SequencePosition } from './sequence-clock';

export type AlignLane = (lane: number, origin: SequencePosition) => SequencePosition;

export class LaneFollower {
	private seen: SequencePosition[] = [];

	remember(positions: readonly SequencePosition[]): void {
		this.seen = positions.map(({ orderIndex, row }) => ({ orderIndex, row }));
	}

	follow(
		leader: number,
		positions: readonly SequencePosition[],
		align: AlignLane
	): readonly SequencePosition[] {
		const origin = positions[leader];
		const seen = this.seen[leader];
		if (
			!origin ||
			(this.seen.length === positions.length &&
				seen.orderIndex === origin.orderIndex &&
				seen.row === origin.row)
		) {
			return positions;
		}
		const aligned = positions.map((position, lane) =>
			lane === leader ? position : align(lane, origin)
		);
		this.remember(aligned);
		return aligned;
	}
}
