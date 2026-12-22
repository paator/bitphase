import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { downloadFile } from '@/lib/utils/file-download';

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
