import { LONG_PRESS_MS, SLOP_PX } from './grid-touch-gestures';

/** Marks a cell that paints on mousedown and mouseover. */
export const PAINT_CELL_ATTRIBUTE = 'data-paint-cell';

/**
 * Lets a finger paint table cells that only know the mouse: hold a cell, then drag over others.
 * Taps and plain drags stay with the browser, so the table still scrolls.
 */
export function touchPaint(element: HTMLElement): () => void {
	const keepCancelable = () => {};
	let start: Touch | null = null;
	let touched: EventTarget | null = null;
	let paintedCell: Element | null = null;
	let pressTimer = 0;

	const cellOf = (target: Element | null) => target?.closest(`[${PAINT_CELL_ATTRIBUTE}]`) ?? null;

	function paint(cell: Element, type: 'mousedown' | 'mouseover'): void {
		paintedCell = cell;
		cell.dispatchEvent(new MouseEvent(type, { bubbles: true }));
	}

	// A touch stays with the element it started on, even after painting removes that element.
	function follow(target: EventTarget | null): void {
		touched?.removeEventListener('touchmove', handleMove as EventListener);
		touched?.removeEventListener('touchend', handleEnd as EventListener);
		touched?.removeEventListener('touchcancel', stop);
		touched = target;
		touched?.addEventListener('touchmove', handleMove as EventListener, { passive: false });
		touched?.addEventListener('touchend', handleEnd as EventListener, { passive: false });
		touched?.addEventListener('touchcancel', stop);
	}

	function stop(): void {
		clearTimeout(pressTimer);
		start = null;
		follow(null);
		if (!paintedCell) return;
		paintedCell = null;
		window.dispatchEvent(new MouseEvent('mouseup'));
	}

	function handleStart(event: TouchEvent): void {
		stop();
		const cell = cellOf(event.target as Element);
		if (!cell || event.touches.length !== 1) return;
		start = event.touches[0];
		follow(event.target);
		pressTimer = window.setTimeout(() => paint(cell, 'mousedown'), LONG_PRESS_MS);
	}

	function handleMove(event: TouchEvent): void {
		if (!start) return;
		const { clientX, clientY } = event.touches[0];
		if (!paintedCell) {
			const moved = Math.hypot(clientX - start.clientX, clientY - start.clientY);
			if (moved >= SLOP_PX) stop();
			return;
		}
		if (event.cancelable) event.preventDefault();
		const cell = cellOf(document.elementFromPoint(clientX, clientY));
		if (cell && cell !== paintedCell && element.contains(cell)) paint(cell, 'mouseover');
	}

	function handleEnd(event: TouchEvent): void {
		// The browser would follow up with a click, which would paint the first cell again.
		if (paintedCell && event.cancelable) event.preventDefault();
		stop();
	}

	element.addEventListener('touchstart', handleStart, { passive: true });
	// Safari decides when a touch starts whether a later move can stop the scrolling.
	element.addEventListener('touchmove', keepCancelable, { passive: false });
	return () => {
		stop();
		element.removeEventListener('touchstart', handleStart);
		element.removeEventListener('touchmove', keepCancelable);
	};
}
