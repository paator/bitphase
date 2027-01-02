const SUSTAIN_MAX = 15;
const HOLD_SHARE = 0.16;

export type FmEnvelope = { ar: number; dr: number; sl: number; rr: number };

export type FmEnvelopeRates = { ar: number; dr: number; rr: number };

export type Point = { x: number; y: number };

export type EnvelopeShape = {
	attack: Point;
	decay: Point;
	keyOff: Point;
	release: Point;
};

function neverReachesSustain({ dr, sl }: FmEnvelope): boolean {
	return dr === 0 && sl > 0;
}

export function envelopeShape(
	envelope: FmEnvelope,
	rateMax: FmEnvelopeRates,
	fade: number | null,
	width: number,
	height: number
): EnvelopeShape {
	const segment = envelopeSegmentWidth(width);
	const span = (speed: number) => (1 - speed) * segment;
	const attack = { x: span(envelope.ar / rateMax.ar), y: 0 };
	const held = neverReachesSustain(envelope);
	const sustainY = held ? 0 : (envelope.sl / SUSTAIN_MAX) * height;
	const decay = { x: attack.x + span(envelope.dr / rateMax.dr), y: sustainY };
	const hold = width * HOLD_SHARE;
	const holdEnd = decay.x + hold;
	const release = { x: holdEnd + span(envelope.rr / rateMax.rr), y: height };
	const faded = held || fade === null ? 0 : ((height - sustainY) * hold) / (hold + span(fade));
	return { attack, decay, keyOff: { x: holdEnd, y: sustainY + faded }, release };
}

export function envelopeSegmentWidth(width: number): number {
	return (width * (1 - HOLD_SHARE)) / 3;
}

export function rateFromSpan(span: number, rateMax: number, width: number): number {
	const rate = Math.round(rateMax * (1 - span / envelopeSegmentWidth(width)));
	return Math.max(0, Math.min(rateMax, rate));
}

export function sustainFromY(y: number, height: number): number {
	return Math.max(0, Math.min(SUSTAIN_MAX, Math.round((y / height) * SUSTAIN_MAX)));
}
