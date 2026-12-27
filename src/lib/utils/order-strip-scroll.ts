export interface OrderStrip {
	/** The visible width, in pixels. */
	length: number;
	cellLength: number;
	count: number;
}

/** Keeps a strip that is longer than the screen from scrolling past its ends. */
export function clampStripScroll(scroll: number, strip: OrderStrip): number {
	const max = Math.max(0, strip.count * strip.cellLength - strip.length);
	return Math.min(Math.max(scroll, 0), max);
}

/** Scrolls as little as possible to show a position together with its neighbours. */
export function scrollStripTo(scroll: number, index: number, strip: OrderStrip): number {
	const first = (index - 1) * strip.cellLength;
	const last = (index + 2) * strip.cellLength - strip.length;
	return clampStripScroll(Math.min(Math.max(scroll, last), first), strip);
}
