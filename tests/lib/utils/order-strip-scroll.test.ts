import { describe, expect, it } from 'vitest';
import { clampStripScroll, scrollStripTo } from '@/lib/utils/order-strip-scroll';

const strip = { length: 100, cellLength: 20, count: 12 };

describe('order strip scroll', () => {
	it('stops at both ends, and never moves a strip that fits', () => {
		expect(clampStripScroll(-5, strip)).toBe(0);
		expect(clampStripScroll(500, strip)).toBe(140);
		expect(clampStripScroll(50, { ...strip, count: 3 })).toBe(0);
	});

	it('stays still while the position and its neighbours are in view', () => {
		expect(scrollStripTo(40, 3, strip)).toBe(40);
		expect(scrollStripTo(40, 5, strip)).toBe(40);
	});

	it('follows a position that leaves the view, up to the ends', () => {
		expect(scrollStripTo(40, 6, strip)).toBe(60);
		expect(scrollStripTo(100, 4, strip)).toBe(60);
		expect(scrollStripTo(0, 11, strip)).toBe(140);
		expect(scrollStripTo(100, 0, strip)).toBe(0);
	});
});
