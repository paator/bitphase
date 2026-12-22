import { describe, expect, it } from 'vitest';
import {
	buildMenuItems,
	chipTypeFromNewSongAction,
	newSongAction,
	newSongOptions
} from '@/lib/config/app-menu';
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

describe('update check', () => {
	const helpLabels = (desktop: boolean) =>
		buildMenuItems({ ay: 1 }, false, desktop)
			.find(({ label }) => label === 'Help')!
			.items!.map(({ label }) => label);

	it('is in the Help menu of the desktop app only', () => {
		expect(helpLabels(true)).toContain('Check for Updates…');
		expect(helpLabels(false)).not.toContain('Check for Updates…');
	});
});

describe('session recovery', () => {
	const fileLabels = (hasRecoverableSession: boolean) =>
		buildMenuItems({ ay: 1 }, false, false, hasRecoverableSession)
			.find(({ label }) => label === 'File')!
			.items!.map(({ label }) => label);

	it('is offered only when an earlier session was kept', () => {
		expect(fileLabels(true)).toContain('Recover Previous Session');
		expect(fileLabels(false)).not.toContain('Recover Previous Session');
	});
});
