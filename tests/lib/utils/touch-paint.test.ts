import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PAINT_CELL_ATTRIBUTE, touchPaint } from '@/lib/utils/touch-paint';

function touch(type: string, y: number): TouchEvent {
	const event = new Event(type, { bubbles: true, cancelable: true });
	return Object.assign(event, { touches: [{ clientX: 0, clientY: y }] }) as unknown as TouchEvent;
}

describe('touchPaint', () => {
	let cells: HTMLElement[];
	let log: string[];
	let detach: () => void;

	beforeEach(() => {
		vi.useFakeTimers();
		log = [];
		const grid = document.createElement('div');
		cells = [0, 1].map((index) => {
			const cell = document.createElement('div');
			cell.setAttribute(PAINT_CELL_ATTRIBUTE, '');
			for (const type of ['mousedown', 'mouseover'])
				cell.addEventListener(type, () => log.push(`${type} ${index}`));
			grid.append(cell);
			return cell;
		});
		document.body.append(grid);
		document.elementFromPoint = (_x, y) => cells[y < 20 ? 0 : 1];
		detach = touchPaint(grid);
	});

	afterEach(() => {
		detach();
		document.body.replaceChildren();
		vi.useRealTimers();
	});

	it('paints after a hold, and each cell once', () => {
		cells[0].dispatchEvent(touch('touchstart', 10));
		vi.advanceTimersByTime(500);
		const move = touch('touchmove', 30);
		cells[0].dispatchEvent(move);
		cells[0].dispatchEvent(touch('touchmove', 32));

		expect(log).toEqual(['mousedown 0', 'mouseover 1']);
		expect(move.defaultPrevented).toBe(true);
	});

	it('keeps painting when the first cell redraws under the finger', () => {
		const label = document.createElement('span');
		cells[0].append(label);
		cells[0].addEventListener('mousedown', () => label.remove());
		const release = vi.fn();
		window.addEventListener('mouseup', release, { once: true });

		label.dispatchEvent(touch('touchstart', 10));
		vi.advanceTimersByTime(500);
		label.dispatchEvent(touch('touchmove', 30));
		label.dispatchEvent(touch('touchend', 30));

		expect(log).toEqual(['mousedown 0', 'mouseover 1']);
		expect(release).toHaveBeenCalledOnce();
	});

	it('leaves a drag without a hold to the browser', () => {
		cells[0].dispatchEvent(touch('touchstart', 10));
		const move = touch('touchmove', 30);
		cells[0].dispatchEvent(move);
		vi.advanceTimersByTime(500);

		expect(log).toEqual([]);
		expect(move.defaultPrevented).toBe(false);
	});
});
