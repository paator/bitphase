import { describe, expect, it } from 'vitest';
import { getDemoMenuItems } from '@/lib/config/demo-songs';

describe('demo song menu', () => {
	it('groups songs under chip-type headers', () => {
		const items = getDemoMenuItems().map((item) => [item.type, item.label]);
		expect(items[0]).toEqual(['header', '1xAY']);
		expect(items).toContainEqual(['normal', 'nIkO - man']);
		expect(items).toContainEqual(['header', '2xAY']);
		expect(items).toContainEqual(['normal', 'Ryu Umemoto (conv. by phase-mod) - Marina']);
		expect(items).toContainEqual(['header', '2xSAA']);
		expect(items).toContainEqual([
			'normal',
			'Sega Sound Team (conv. by phase-mod) - Angel Island Act 1'
		]);
		expect(items).toContainEqual(['header', '2xYM2203']);
		expect(items).toContainEqual(['normal', 'Otomata Labs - Tech Support From Moe-Bius']);
		expect(items).toContainEqual(['header', 'AY with timers']);
		expect(items).toContainEqual(['normal', 'Otomata Labs - Atarized']);
	});

	it('lists the AY groups before the other chips', () => {
		const headers = getDemoMenuItems().filter((item) => item.type === 'header');
		expect(headers.map((item) => item.label)).toEqual([
			'1xAY',
			'2xAY',
			'AY with timers',
			'2xYM2203',
			'2xSAA'
		]);
	});
});
