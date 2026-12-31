import { LONG_PRESS_MS, SLOP_PX } from './grid-touch-gestures';

export const PAINT_CELL_ATTRIBUTE = 'data-paint-cell';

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
		if (paintedCell && event.cancelable) event.preventDefault();
		stop();
	}

	element.addEventListener('touchstart', handleStart, { passive: true });
	element.addEventListener('touchmove', keepCancelable, { passive: false });
	return () => {
		stop();
		element.removeEventListener('touchstart', handleStart);
		element.removeEventListener('touchmove', keepCancelable);
	};
}
