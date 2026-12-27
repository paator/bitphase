/** iPads report themselves as Macs, but Macs have no touch screen. */
export function isIos(): boolean {
	return (
		/iPhone|iPad|iPod/.test(navigator.userAgent) ||
		(navigator.userAgent.includes('Macintosh') && navigator.maxTouchPoints > 1)
	);
}

/**
 * iOS zooms the page when a field with small text gets the focus. A maximum scale turns that off,
 * and iOS still lets the user pinch. Other browsers would block the pinch, so they do not get it.
 */
export function preventFocusZoom(): void {
	if (!isIos()) return;
	const viewport = document.querySelector<HTMLMetaElement>('meta[name="viewport"]');
	if (viewport) viewport.content += ', maximum-scale=1';
}
