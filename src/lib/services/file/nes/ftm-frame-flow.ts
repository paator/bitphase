const FRAME_JUMP = 2;
const ROW_SKIP = 3;

interface FlowCell {
	effects: { number: number; param: number }[];
}

export type FlowCells = Map<number, Map<number, Map<number, FlowCell>>>;

export interface FrameSkip {
	channel: number;
	row: number;
	targetRow: number;
}

export class FtmFrameFlow {
	private constructor(
		readonly length: number,
		readonly skip: FrameSkip | undefined,
		private readonly firstRow: number
	) {}

	static trace(
		frames: readonly number[][],
		cells: FlowCells,
		patternLength: number
	): FtmFrameFlow[] {
		let entryRow = 0;
		return frames.map((frame) => {
			const flow = FtmFrameFlow.enter(frame, cells, patternLength, entryRow);
			entryRow = flow.skip?.targetRow ?? 0;
			return flow;
		});
	}

	private static enter(
		frame: readonly number[],
		cells: FlowCells,
		patternLength: number,
		entryRow: number
	): FtmFrameFlow {
		const firstRow = Math.min(entryRow, patternLength - 1);
		const commands = (number: number, endRow: number) =>
			FtmFrameFlow.commands(frame, cells, number).filter(
				({ row }) => row >= firstRow && row < endRow
			);
		const length = Math.min(
			patternLength,
			...commands(FRAME_JUMP, patternLength).map(({ row }) => row + 1)
		);
		const skips = commands(ROW_SKIP, length);
		const skipRow = Math.min(...skips.map(({ row }) => row));
		return new FtmFrameFlow(
			length,
			skips.findLast(({ row }) => row === skipRow),
			firstRow
		);
	}

	private static commands(
		frame: readonly number[],
		cells: FlowCells,
		number: number
	): FrameSkip[] {
		return frame.flatMap((patternIndex, channel) =>
			[...(cells.get(channel)?.get(patternIndex) ?? [])].flatMap(([row, { effects }]) =>
				effects
					.filter((effect) => effect.number === number)
					.map(({ param }) => ({ channel, row, targetRow: param & 0xff }))
			)
		);
	}

	plays(row: number): boolean {
		return row >= this.firstRow && row <= (this.skip?.row ?? this.length - 1);
	}
}
