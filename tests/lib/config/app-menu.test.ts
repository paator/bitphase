import { describe, expect, it } from 'vitest';
import { chipTypeFromNewSongAction, newSongAction, newSongOptions } from '@/lib/config/app-menu';
import { getAllChips } from '@/lib/chips/registry';

describe('new song options', () => {
	it('lists one option per registered chip', () => {
		const chips = getAllChips();
		expect(newSongOptions.map((option) => option.action)).toEqual(
			chips.map((chip) => newSongAction(chip.type))
		);
		expect(newSongOptions.map((option) => option.label)).toEqual(
			chips.map((chip) => chip.newSong.label)
		);
	});

	it('maps new song actions back to chip types', () => {
		expect(chipTypeFromNewSongAction(newSongAction('gameboy'))).toBe('gameboy');
		expect(chipTypeFromNewSongAction('new-project')).toBeNull();
	});
});
