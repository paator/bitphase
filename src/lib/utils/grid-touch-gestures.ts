export interface PointerPosition {
	clientX: number;
	clientY: number;
}

export interface GridTouchHandlers {
	axis?: 'x' | 'y';
	rowHeight: () => number;
	onScroll: (rows: number) => void;
	/** Return true to consume the hold without starting a selection or a tap. */
	onLongPress?: (position: PointerPosition) => boolean;
	onSelectStart: (position: PointerPosition) => boolean;
	onSelectMove: (position: PointerPosition) => void;
	onSelectEnd: () => void;
}

export const LONG_PRESS_MS = 400;
export const SLOP_PX = 8;
const FLING_MAX_REST_MS = 60;
const FLING_MIN_SPEED = 0.2;
const FLING_FRICTION_MS = 325;

export function gridTouchGestures(handlers: GridTouchHandlers) {
	return (element: HTMLElement): (() => void) => {
		let mode: 'idle' | 'pressing' | 'scrolling' | 'selecting' | 'consumed' = 'idle';
		const along = ({ clientX, clientY }: PointerPosition) =>
			handlers.axis === 'x' ? clientX : clientY;
		let start: PointerPosition = { clientX: 0, clientY: 0 };
		let last = 0;
		let lastTime = 0;
		let speed = 0;
		let leftover = 0;
		let pressTimer = 0;
		let flingFrame = 0;

		function scrollBy(pixels: number): void {
			leftover += pixels / handlers.rowHeight();
			const rows = Math.trunc(leftover);
			if (rows === 0) return;
			leftover -= rows;
			handlers.onScroll(rows);
		}

		function fling(): void {
			let previous = performance.now();
			const step = (now: number) => {
				const elapsed = Math.max(0, now - previous);
				previous = now;
				scrollBy(speed * elapsed);
				speed *= Math.exp(-elapsed / FLING_FRICTION_MS);
				flingFrame = Math.abs(speed) > 0.02 ? requestAnimationFrame(step) : 0;
			};
			flingFrame = requestAnimationFrame(step);
		}

		function stop(): void {
			clearTimeout(pressTimer);
			cancelAnimationFrame(flingFrame);
			flingFrame = 0;
			if (mode === 'selecting') handlers.onSelectEnd();
			mode = 'idle';
		}

		function handleStart(event: TouchEvent): void {
			const wasFlinging = flingFrame !== 0;
			stop();
			if (event.touches.length !== 1) return;
			if (wasFlinging && event.cancelable) event.preventDefault();
			const { clientX, clientY } = event.touches[0];
			start = { clientX, clientY };
			last = along(start);
			lastTime = event.timeStamp;
			speed = 0;
			leftover = 0;
			mode = 'pressing';
			pressTimer = window.setTimeout(() => {
				if (handlers.onLongPress?.(start)) mode = 'consumed';
				else if (handlers.onSelectStart(start)) mode = 'selecting';
			}, LONG_PRESS_MS);
		}

		function handleMove(event: TouchEvent): void {
			if (mode === 'idle') return;
			const { clientX, clientY } = event.touches[0];
			if (mode === 'pressing') {
				const x = Math.abs(clientX - start.clientX);
				const y = Math.abs(clientY - start.clientY);
				if (Math.max(x, y) < SLOP_PX) return;
				clearTimeout(pressTimer);
				const followsAxis = handlers.axis === 'x' ? x > y : y > x;
				mode = followsAxis ? 'scrolling' : 'idle';
				if (mode === 'idle') return;
			}
			if (event.cancelable) event.preventDefault();
			if (mode === 'consumed') return;
			if (mode === 'selecting') {
				handlers.onSelectMove({ clientX, clientY });
				return;
			}
			const position = along({ clientX, clientY });
			const moved = last - position;
			const elapsed = Math.max(1, event.timeStamp - lastTime);
			speed = 0.6 * (moved / elapsed) + 0.4 * speed;
			last = position;
			lastTime = event.timeStamp;
			scrollBy(moved);
		}

		function handleEnd(event: TouchEvent): void {
			const ended = mode;
			stop();
			if (ended !== 'scrolling' && ended !== 'selecting' && ended !== 'consumed') return;
			if (event.cancelable) event.preventDefault();
			const rested = event.timeStamp - lastTime > FLING_MAX_REST_MS;
			if (ended === 'scrolling' && !rested && Math.abs(speed) > FLING_MIN_SPEED) fling();
		}

		element.addEventListener('touchstart', handleStart, { passive: false });
		element.addEventListener('touchmove', handleMove, { passive: false });
		element.addEventListener('touchend', handleEnd, { passive: false });
		element.addEventListener('touchcancel', stop);
		return () => {
			stop();
			element.removeEventListener('touchstart', handleStart);
			element.removeEventListener('touchmove', handleMove);
			element.removeEventListener('touchend', handleEnd);
			element.removeEventListener('touchcancel', stop);
		};
	};
}
