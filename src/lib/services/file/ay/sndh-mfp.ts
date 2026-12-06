export const MFP_CLOCK_HZ = 2_457_600;

const MFP_DIVISORS = [4, 10, 16, 50, 64, 100, 200] as const;

export type MfpDelay = {
	count: number;
	prescaler: number;
};

export function encodeMfpDelay(rateHz: number): MfpDelay {
	const ticks = rateHz > 0 ? MFP_CLOCK_HZ / rateHz : Number.POSITIVE_INFINITY;
	let best: { count: number; prescaler: number; error: number } | null = null;
	for (let index = 0; index < MFP_DIVISORS.length; index++) {
		const divisor = MFP_DIVISORS[index]!;
		const raw = Math.round(ticks / divisor);
		if (raw < 1 || raw > 256) {
			continue;
		}
		const error = Math.abs(raw * divisor - ticks);
		const count = raw === 256 ? 0 : raw;
		const prescaler = index + 1;
		if (
			!best ||
			error < best.error - 1e-6 ||
			(Math.abs(error - best.error) <= 1e-6 && prescaler < best.prescaler)
		) {
			best = { count, prescaler, error };
		}
	}
	if (!best) {
		if (ticks < MFP_DIVISORS[0]!) {
			return { count: 1, prescaler: 1 };
		}
		return { count: 0, prescaler: 7 };
	}
	return { count: best.count, prescaler: best.prescaler };
}

export function mfpDelayTicks(delay: MfpDelay): number {
	const count = delay.count === 0 ? 256 : delay.count;
	return count * MFP_DIVISORS[delay.prescaler - 1]!;
}
