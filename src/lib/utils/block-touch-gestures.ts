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
