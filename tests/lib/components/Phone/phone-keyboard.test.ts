import { describe, expect, it } from 'vitest';
import { pianoKeys } from '@/lib/components/Phone/phone-keyboard';

describe('pianoKeys', () => {
	it('names every note of the shown octaves', () => {
		const notes = pianoKeys(4, 2).map(({ note }) => note);

		expect(notes).toHaveLength(24);
		expect(notes.slice(0, 3)).toEqual(['C-4', 'C#4', 'D-4']);
		expect(notes.at(-1)).toBe('B-5');
	});

	it('fills the width with white keys and centers black keys between them', () => {
		const keys = pianoKeys(3, 1);
		const white = keys.filter(({ isBlack }) => !isBlack);
		const [c, cSharp, d] = keys;

		expect(white.reduce((sum, { width }) => sum + width, 0)).toBeCloseTo(100);
		expect(cSharp.left + cSharp.width / 2).toBeCloseTo(d.left);
		expect(c.left).toBe(0);
	});
});
