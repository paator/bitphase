import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { gridTouchGestures } from '@/lib/utils/grid-touch-gestures';

const ROW_HEIGHT = 20;

function setUp(canSelect = true, axis?: 'x' | 'y') {
	const listeners = new Map<string, (event: unknown) => void>();
	const element = {
		addEventListener: (type: string, listener: (event: unknown) => void) =>
			listeners.set(type, listener),
		removeEventListener: (type: string) => listeners.delete(type)
	} as unknown as HTMLElement;
	const handlers = {
		axis,
		rowHeight: () => ROW_HEIGHT,
		onScroll: vi.fn(),
		onLongPress: vi.fn(() => false),
		onSelectStart: vi.fn(() => canSelect),
		onSelectMove: vi.fn(),
		onSelectEnd: vi.fn()
	};
	const detach = gridTouchGestures(handlers)(element);
	let time = 0;
	const send = (type: string, points: [number, number][]) => {
		time += 200;
		const event = {
			touches: points.map(([clientX, clientY]) => ({ clientX, clientY })),
			timeStamp: time,
			cancelable: true,
			preventDefault: vi.fn()
		};
		listeners.get(type)?.(event);
		return event;
	};
	return { handlers, send, detach, listeners };
}

const scrolledRows = (onScroll: ReturnType<typeof vi.fn>) =>
	onScroll.mock.calls.reduce((sum, [rows]) => sum + rows, 0);

describe('gridTouchGestures', () => {
	beforeEach(() => {
		vi.useFakeTimers();
		vi.stubGlobal('window', globalThis);
	});
	afterEach(() => {
		vi.useRealTimers();
		vi.unstubAllGlobals();
	});

	it('moves later rows up when the finger moves up', () => {
		const { handlers, send } = setUp();
		send('touchstart', [[50, 200]]);
		send('touchmove', [[50, 170]]);
		send('touchmove', [[50, 140]]);

		expect(scrolledRows(handlers.onScroll)).toBe(3);
	});

	it('follows sideways drags instead when the grid runs from left to right', () => {
		const { handlers, send } = setUp(true, 'x');
		send('touchstart', [[200, 50]]);
		send('touchmove', [[170, 50]]);
		send('touchmove', [[140, 50]]);
		expect(scrolledRows(handlers.onScroll)).toBe(3);

		send('touchstart', [[200, 50]]);
		send('touchmove', [[200, 110]]);
		expect(scrolledRows(handlers.onScroll)).toBe(3);
	});

	it('leaves taps and horizontal drags to the browser', () => {
		const { handlers, send } = setUp();
		send('touchstart', [[50, 200]]);
		expect(send('touchend', []).preventDefault).not.toHaveBeenCalled();

		send('touchstart', [[50, 200]]);
		expect(send('touchmove', [[90, 205]]).preventDefault).not.toHaveBeenCalled();
		send('touchmove', [[90, 100]]);
		expect(handlers.onScroll).not.toHaveBeenCalled();
	});

	it('consumes a header hold without muting, selecting or scrolling on release', () => {
		const { handlers, send } = setUp();
		handlers.onLongPress.mockReturnValue(true);
		send('touchstart', [[80, 8]]);
		vi.advanceTimersByTime(500);
		send('touchmove', [[80, 70]]);
		const end = send('touchend', []);

		expect(handlers.onLongPress).toHaveBeenCalledExactlyOnceWith({ clientX: 80, clientY: 8 });
		expect(handlers.onSelectStart).not.toHaveBeenCalled();
		expect(handlers.onSelectMove).not.toHaveBeenCalled();
		expect(handlers.onSelectEnd).not.toHaveBeenCalled();
		expect(handlers.onScroll).not.toHaveBeenCalled();
		expect(end.preventDefault).toHaveBeenCalled();

		send('touchstart', [[80, 8]]);
		expect(send('touchend', []).preventDefault).not.toHaveBeenCalled();
	});

	it('cancels the header hold for taps, swipes and interrupted touches', () => {
		const { handlers, send } = setUp();
		handlers.onLongPress.mockReturnValue(true);
		for (const type of ['touchend', 'touchcancel', 'touchmove']) {
			send('touchstart', [[80, 8]]);
			send(type, type === 'touchmove' ? [[120, 8]] : []);
			vi.advanceTimersByTime(500);
		}
		expect(handlers.onLongPress).not.toHaveBeenCalled();
	});

	it('selects after a long press', () => {
		const { handlers, send } = setUp();
		send('touchstart', [[50, 200]]);
		vi.advanceTimersByTime(500);
		send('touchmove', [[60, 260]]);
		const end = send('touchend', []);

		expect(handlers.onSelectStart).toHaveBeenCalledWith({ clientX: 50, clientY: 200 });
		expect(handlers.onSelectMove).toHaveBeenCalledWith({ clientX: 60, clientY: 260 });
		expect(handlers.onSelectEnd).toHaveBeenCalledOnce();
		expect(end.preventDefault).toHaveBeenCalled();
		expect(handlers.onScroll).not.toHaveBeenCalled();
	});

	it('ends a selection when a second finger touches or the grid goes away', () => {
		const first = setUp();
		first.send('touchstart', [[50, 200]]);
		vi.advanceTimersByTime(500);
		first.send('touchstart', [
			[50, 200],
			[80, 200]
		]);
		expect(first.handlers.onSelectEnd).toHaveBeenCalledOnce();

		const second = setUp();
		second.send('touchstart', [[50, 200]]);
		vi.advanceTimersByTime(500);
		second.detach();
		expect(second.handlers.onSelectEnd).toHaveBeenCalledOnce();
		expect(second.listeners.size).toBe(0);
	});
});
