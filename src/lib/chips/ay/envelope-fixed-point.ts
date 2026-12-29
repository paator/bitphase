// The editor exposes one hex digit below the radix point. Playback keeps the
// original floating-point period until the user actually edits this cell.
export const FRACTION_OFFSET = 5;
export const PERIOD_WIDTH = FRACTION_OFFSET + 1;

export function formatEnvelopePeriod(period: number, note?: string | null): string {
	if (!period) return '......';
	const units = Math.round(Math.max(0, period) * 16);
	const whole = Math.floor(units / 16)
		.toString(16)
		.toUpperCase()
		.padStart(4, '0');
	const digit = (units % 16).toString(16).toUpperCase();
	return `${note ? note.padEnd(4, ' ') : whole}.${digit}`;
}

export function editEnvelopeDigit(period: number, offset: number, digit: string): number {
	const units = Math.round(Math.max(0, period) * 16);
	const shift = offset === FRACTION_OFFSET ? 0 : (4 - offset) * 4;
	const next = (units & ~(15 << shift)) | (parseInt(digit, 16) << shift);
	return Math.min(0xffff, next / 16) || -1;
}
