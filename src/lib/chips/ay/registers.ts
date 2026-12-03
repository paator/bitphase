export const AY_REGISTER_COUNT = 14;

export const DEFAULT_AY_REGISTERS: readonly number[] = Array.from(
	{ length: AY_REGISTER_COUNT },
	() => 0
);

const AY_TONE_PERIOD_REGISTERS = [0, 2, 4] as const;
const AY_NOISE_PERIOD_REGISTER = 6;
const AY_ENVELOPE_PERIOD_REGISTER = 11;

function scalePeriod(value: number, sourceHz: number, targetHz: number, max: number): number {
	if (value <= 0) return 0;
	const scaled = Math.round((value * targetHz) / sourceHz);
	if (scaled < 1) return 1;
	if (scaled > max) return max;
	return scaled;
}

export function scaleAyRegistersForClock(
	registers: readonly number[],
	sourceHz: number,
	targetHz: number
): number[] {
	const out = registers.slice(0, AY_REGISTER_COUNT);
	while (out.length < AY_REGISTER_COUNT) out.push(0);
	if (!(sourceHz > 0) || !(targetHz > 0) || sourceHz === targetHz) {
		return out.map((value) => value & 0xff);
	}
	for (const index of AY_TONE_PERIOD_REGISTERS) {
		const period = (out[index]! & 0xff) | ((out[index + 1]! & 0x0f) << 8);
		const next = scalePeriod(period, sourceHz, targetHz, 0xfff);
		out[index] = next & 0xff;
		out[index + 1] = (next >> 8) & 0x0f;
	}
	out[AY_NOISE_PERIOD_REGISTER] = scalePeriod(
		out[AY_NOISE_PERIOD_REGISTER]! & 0x1f,
		sourceHz,
		targetHz,
		0x1f
	);
	const envelope =
		(out[AY_ENVELOPE_PERIOD_REGISTER]! & 0xff) |
		((out[AY_ENVELOPE_PERIOD_REGISTER + 1]! & 0xff) << 8);
	const nextEnvelope = scalePeriod(envelope, sourceHz, targetHz, 0xffff);
	out[AY_ENVELOPE_PERIOD_REGISTER] = nextEnvelope & 0xff;
	out[AY_ENVELOPE_PERIOD_REGISTER + 1] = (nextEnvelope >> 8) & 0xff;
	return out.map((value) => value & 0xff);
}
