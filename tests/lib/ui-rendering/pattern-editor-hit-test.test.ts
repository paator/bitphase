import { describe, expect, it } from 'vitest';
import { columnHoverFieldAtX } from '@/lib/ui-rendering/pattern-editor-hit-test';
import type { CellPosition } from '@/lib/ui-rendering/pattern-editor-text-parser';

function cell(x: number, width: number, fieldKey: string, charIndex = 0): CellPosition {
	return { x, width, charIndex, fieldKey };
}

const SAA_FIELDS = new Set(['env0', 'env1', 'noise0', 'noise1']);

describe('columnHoverFieldAtX', () => {
	const cells = [
		cell(20, 16, 'row', 0),
		cell(44, 8, 'noise0', 4),
		cell(60, 24, 'note', 8),
		cell(100, 8, 'env0', 20),
		cell(108, 8, 'env0', 21),
		cell(124, 16, 'instrument', 24)
	];

	it('covers the space around a one-digit noise column', () => {
		expect(columnHoverFieldAtX(cells, 44, 8, SAA_FIELDS)).toEqual({
			fieldKey: 'noise0',
			charIndex: 4
		});
		expect(columnHoverFieldAtX(cells, 36, 8, SAA_FIELDS)?.fieldKey).toBe('noise0');
		expect(columnHoverFieldAtX(cells, 55, 8, SAA_FIELDS)?.fieldKey).toBe('noise0');
		expect(columnHoverFieldAtX(cells, 66, 8, SAA_FIELDS)).toBeNull();
	});

	it('treats both envelope digits and the gap beside them as one target', () => {
		expect(columnHoverFieldAtX(cells, 100, 8, SAA_FIELDS)).toEqual({
			fieldKey: 'env0',
			charIndex: 20
		});
		expect(columnHoverFieldAtX(cells, 112, 8, SAA_FIELDS)?.fieldKey).toBe('env0');
		expect(columnHoverFieldAtX(cells, 92, 8, SAA_FIELDS)?.fieldKey).toBe('env0');
		expect(columnHoverFieldAtX(cells, 126, 8, SAA_FIELDS)).toBeNull();
	});

	it('covers every field when no set is given', () => {
		expect(columnHoverFieldAtX(cells, 70, 8)?.fieldKey).toBe('note');
		expect(columnHoverFieldAtX(cells, 130, 8)?.fieldKey).toBe('instrument');
	});

	it('picks the envelope digit on the channel under the pointer', () => {
		const shapes = [
			cell(20, 8, 'envelopeShape', 10),
			cell(40, 24, 'note', 20),
			cell(80, 8, 'envelopeShape', 40)
		];
		const fields = new Set(['envelopeShape']);
		expect(columnHoverFieldAtX(shapes, 20, 8, fields)).toEqual({
			fieldKey: 'envelopeShape',
			charIndex: 10
		});
		expect(columnHoverFieldAtX(shapes, 80, 8, fields)).toEqual({
			fieldKey: 'envelopeShape',
			charIndex: 40
		});
	});
});
