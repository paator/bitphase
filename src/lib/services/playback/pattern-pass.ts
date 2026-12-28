import type { Pattern } from '../../models/song';
import { findPatternJumpRow } from '../../../../public/tracker/pattern-jump.js';

export class PatternPass {
	private constructor(
		readonly firstRow: number,
		readonly lastRow: number,
		readonly nextEntryRow: number
	) {}

	static enter(patternsBySong: readonly Pattern[], entryRow: number): PatternPass {
		const patternEnd = (patternsBySong[0]?.length ?? 0) - 1;
		const firstRow = Math.max(0, Math.min(entryRow, patternEnd));
		for (let row = firstRow; row <= patternEnd; row++) {
			for (const pattern of patternsBySong) {
				const jumpRow = findPatternJumpRow(pattern, row);
				if (jumpRow !== null) return new PatternPass(firstRow, row, jumpRow);
			}
		}
		return new PatternPass(firstRow, patternEnd, 0);
	}

	static allBefore(
		endOrderIndex: number,
		patternOrder: readonly number[],
		patternsBySong: readonly (readonly Pattern[] | undefined)[]
	): PatternPass[] {
		let entryRow = 0;
		return patternOrder.slice(0, Math.max(0, endOrderIndex)).map((patternId) => {
			const patterns = patternsBySong.flatMap(
				(songPatterns) => songPatterns?.find(({ id }) => id === patternId) ?? []
			);
			const pass = PatternPass.enter(patterns, entryRow);
			entryRow = pass.nextEntryRow;
			return pass;
		});
	}
}
