import { describe, expect, it } from 'vitest';
import {
	buildMenuItems,
	newSongAction,
	newSongOptions,
	songTypeFromNewSongAction,
	toPhoneMenuItems
} from '@/lib/config/app-menu';
import { getAllChips } from '@/lib/chips/registry';

describe('new song options', () => {
	it('lists one option per chip that can be added', () => {
		const chips = getAllChips().filter((chip) => chip.newSong);
		expect(newSongOptions.map((option) => option.action)).toEqual(
			chips.map(({ type }) => newSongAction(type))
		);
		expect(newSongOptions.map((option) => option.label)).toEqual(
			chips.map(({ newSong }) => newSong!.label)
		);
	});

	it('maps new song actions back to chip types', () => {
		expect(songTypeFromNewSongAction(newSongAction('gameboy'))).toBe('gameboy');
		expect(songTypeFromNewSongAction('new-project')).toBeNull();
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

describe('phone view', () => {
	it('can be reopened from the View menu on a phone only', () => {
		const viewLabels = (isPhone: boolean) =>
			buildMenuItems({ ay: 1 }, false, false, false, isPhone)
				.find(({ label }) => label === 'View')!
				.items!.map(({ label }) => label);

		expect(viewLabels(true)).toContain('Phone view');
		expect(viewLabels(false)).not.toContain('Phone view');
	});
});

describe('phone menus', () => {
	const menus = toPhoneMenuItems(buildMenuItems({ ay: 1 }, true, false, false, true));
	const actions = menus.flatMap((menu) => (menu.items ?? [menu]).map(({ action }) => action));

	it('lists touch controls under Help only in the phone layout', () => {
		const help = menus.find(({ label }) => label === 'Help');
		expect(help?.items?.map(({ action }) => action)).toContain('touch-controls');
		expect(
			buildMenuItems({ ay: 1 }, true, false, false, true).flatMap(
				(menu) => menu.items?.map((item) => item.action) ?? []
			)
		).not.toContain('touch-controls');
	});

	it('open every kind of file with one item', () => {
		expect(actions).toContain('open-any');
		expect(actions).not.toContain('import-module');
	});

	it('lead to the full editor instead of the phone view', () => {
		expect(actions).toContain('full-editor');
		expect(actions).not.toContain('phone-view');
	});

	it('leave out what the phone view has no use for', () => {
		expect(menus.map(({ label }) => label)).toEqual(['File', 'View', 'Settings', 'Help']);
		expect(actions).not.toContain('edit-view-piano-roll');
		expect(actions).not.toContain('toggle-expand-panel');
	});
});
