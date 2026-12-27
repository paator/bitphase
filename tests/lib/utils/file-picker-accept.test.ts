import { afterEach, expect, it, vi } from 'vitest';
import { filePickerAccept } from '@/lib/utils/file-picker-accept';

afterEach(() => vi.unstubAllGlobals());

it.each([
	['iPhone', 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)', 5, ''],
	['iPad', 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 5, ''],
	['Mac', 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 0, '.btp'],
	['Android', 'Mozilla/5.0 (Linux; Android 15)', 5, '.btp']
])('filters by extension only where it is safe: %s', (_, userAgent, maxTouchPoints, expected) => {
	vi.stubGlobal('navigator', { userAgent, maxTouchPoints });
	expect(filePickerAccept('.btp')).toBe(expected);
});
