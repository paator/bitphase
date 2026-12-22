import { expect, it } from 'vitest';
import { pt3ModeGuide } from '@/lib/chips/ay/pt3-mode-guide';

const textOf = (enabled: boolean, songCount: number) =>
	pt3ModeGuide(enabled, songCount)
		.sections.flatMap(({ items }) => items)
		.join('\n');

it('mentions separate or shared orders only with several AYs', () => {
	expect(textOf(true, 2)).toContain('Each AY gets its own pattern order');
	expect(textOf(true, 1)).not.toContain('Each AY gets its own pattern order');
	expect(textOf(false, 3)).toContain('All AYs share one pattern order');
	expect(textOf(false, 1)).not.toContain('All AYs share one pattern order');
});
