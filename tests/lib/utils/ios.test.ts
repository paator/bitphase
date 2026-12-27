import { afterEach, expect, it, vi } from 'vitest';
import { preventFocusZoom } from '@/lib/utils/ios';

afterEach(() => {
	vi.unstubAllGlobals();
	document.head.replaceChildren();
});

it.each([
	['iPhone', 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)', true],
	['Android', 'Mozilla/5.0 (Linux; Android 15)', false]
])('limits the scale only where pinching still works: %s', (_, userAgent, limited) => {
	document.head.innerHTML = '<meta name="viewport" content="width=device-width" />';
	vi.stubGlobal('navigator', { userAgent, maxTouchPoints: 5 });

	preventFocusZoom();

	const { content } = document.querySelector<HTMLMetaElement>('meta[name="viewport"]')!;
	expect(content.includes('maximum-scale=1')).toBe(limited);
});
