/**
 * Keeps a surface that handles its own pointer events free of the browser's touch gestures.
 * iOS selects nearby text on a double tap or a long press, even next to `user-select: none`,
 * and only a cancelled touch stops that. Svelte's `ontouchstart` is passive and cannot cancel.
 */
export function blockTouchGestures(element: HTMLElement): () => void {
	const cancel = (event: TouchEvent) => {
		if (event.cancelable) event.preventDefault();
	};
	element.addEventListener('touchstart', cancel, { passive: false });
	element.addEventListener('touchend', cancel, { passive: false });
	return () => {
		element.removeEventListener('touchstart', cancel);
		element.removeEventListener('touchend', cancel);
	};
}
