import { beforeEach, describe, expect, it, vi } from 'vitest';

const { check, confirm, message, relaunch } = vi.hoisted(() => ({
	check: vi.fn(),
	confirm: vi.fn(),
	message: vi.fn(),
	relaunch: vi.fn()
}));
vi.mock('@tauri-apps/plugin-updater', () => ({ check }));
vi.mock('@tauri-apps/plugin-dialog', () => ({ confirm, message }));
vi.mock('@tauri-apps/plugin-process', () => ({ relaunch }));

import { createDesktopUpdateCheck } from '@/lib/services/desktop/updates';

const makeUpdate = () => ({
	version: '1.2.3',
	download: vi.fn(async () => {}),
	install: vi.fn(async () => {}),
	close: vi.fn(async () => {})
});

describe('desktop update check', () => {
	beforeEach(() => vi.resetAllMocks());

	it('says when the app is up to date', async () => {
		check.mockResolvedValue(null);
		const setStatus = vi.fn();
		await createDesktopUpdateCheck(async () => {}, setStatus)();
		expect(message).toHaveBeenCalledWith('You’re running the latest version of Bitphase.');
		expect(setStatus).toHaveBeenLastCalledWith('');
	});

	it('ignores a second click while a check is running', async () => {
		let finish = (_: null) => {};
		check.mockReturnValue(new Promise((resolve) => (finish = resolve)));
		const checkForUpdates = createDesktopUpdateCheck(async () => {}, vi.fn());
		const first = checkForUpdates();
		await checkForUpdates();
		finish(null);
		await first;
		expect(check).toHaveBeenCalledTimes(1);
	});

	it('saves the session before it installs a downloaded update', async () => {
		const update = makeUpdate();
		check.mockResolvedValue(update);
		confirm.mockResolvedValueOnce(true).mockResolvedValueOnce(false).mockResolvedValue(true);
		const prepareRestart = vi.fn(async () => expect(update.install).not.toHaveBeenCalled());
		const checkForUpdates = createDesktopUpdateCheck(prepareRestart, vi.fn());
		await checkForUpdates();
		expect(update.install).not.toHaveBeenCalled();
		await checkForUpdates();
		expect(update.download).toHaveBeenCalledTimes(1);
		expect(prepareRestart).toHaveBeenCalled();
		expect(update.install).toHaveBeenCalled();
		expect(relaunch).toHaveBeenCalled();
	});
});
