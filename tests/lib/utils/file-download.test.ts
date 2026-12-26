// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { invoke, isTauri } from '@tauri-apps/api/core';
import { message } from '@tauri-apps/plugin-dialog';
import { downloadFile } from '@/lib/utils/file-download';

vi.mock('@tauri-apps/api/core', () => ({ invoke: vi.fn(), isTauri: vi.fn(() => false) }));
vi.mock('@tauri-apps/plugin-dialog', () => ({ message: vi.fn() }));

describe('downloadFile', () => {
	const link = { href: '', download: '', click: vi.fn() };
	const revoke = vi.fn();

	beforeEach(() => {
		vi.useFakeTimers();
		vi.stubGlobal('document', {
			createElement: () => link,
			body: { appendChild: vi.fn(), removeChild: vi.fn() }
		});
		vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:song');
		vi.spyOn(URL, 'revokeObjectURL').mockImplementation(revoke);
	});

	afterEach(() => {
		vi.useRealTimers();
		vi.unstubAllGlobals();
		vi.restoreAllMocks();
	});

	it('keeps the file readable after the click and releases it later', () => {
		downloadFile(new Blob(['song']), 'song.btp');

		expect(link.click).toHaveBeenCalledOnce();
		expect(link.download).toBe('song.btp');
		vi.advanceTimersByTime(5_000);
		expect(revoke).not.toHaveBeenCalled();
		vi.runAllTimers();
		expect(revoke).toHaveBeenCalledWith('blob:song');
	});
});

describe('downloadFile in the desktop app', () => {
	beforeEach(() => {
		vi.mocked(isTauri).mockReturnValue(true);
		vi.mocked(invoke).mockReset();
		vi.mocked(message).mockReset();
	});

	afterEach(() => {
		vi.mocked(isTauri).mockReturnValue(false);
	});

	it('hands the file to the native save dialog', async () => {
		vi.mocked(invoke).mockResolvedValue(true);

		expect(await downloadFile(new Blob(['song']), 'żółw.btp')).toBe(true);
		expect(invoke).toHaveBeenCalledWith('save_file', new TextEncoder().encode('song'), {
			headers: { 'x-file-name': encodeURIComponent('żółw.btp') }
		});
	});

	it('reports a cancelled dialog as not saved', async () => {
		vi.mocked(invoke).mockResolvedValue(false);

		expect(await downloadFile(new Blob(['song']), 'song.btp')).toBe(false);
		expect(message).not.toHaveBeenCalled();
	});

	it('shows an error when the file cannot be written', async () => {
		vi.mocked(invoke).mockRejectedValue('access denied');

		expect(await downloadFile(new Blob(['song']), 'song.btp')).toBe(false);
		expect(message).toHaveBeenCalledWith('Could not save song.btp: access denied', {
			kind: 'error'
		});
	});
});
