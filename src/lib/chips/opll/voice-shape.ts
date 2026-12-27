import type { OpllOperator, OpllVoice } from './patch';

const RATE_MAX = 15;
const SUSTAIN_MAX = 15;
const HOLD_SHARE = 0.16;
const LEVEL_STEP_DB = 0.75;
const SUSTAIN_STEP_DB = 3;
/** How far a full-level modulator shifts the carrier, and itself at the highest feedback */
const MODULATION_CYCLES = 4;
const FEEDBACK_CYCLES = 2;
const FEEDBACK_MAX = 7;

/** Frequency multiplier for each register value, as in the YM2413 manual */
export const OPLL_MULTIPLIERS = [0.5, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 10, 12, 12, 15, 15];

export function opllMultiplierLabel(mult: number): string {
	const multiplier = OPLL_MULTIPLIERS[mult]!;
	return multiplier === 0.5 ? '×½' : `×${multiplier}`;
}

export type Point = { x: number; y: number };

export type EnvelopeShape = {
	attack: Point;
	decay: Point;
	keyOff: Point;
	release: Point;
};

/**
 * Where the corners of an envelope sit in a graph. Each rate gets a third of what the hold leaves,
 * and slow rates take more of it. The widths rank the rates and are not to scale in time.
 */
export function envelopeShape(
	operator: Pick<OpllOperator, 'ar' | 'dr' | 'sl' | 'rr' | 'sustained'>,
	width: number,
	height: number
): EnvelopeShape {
	const segment = envelopeSegmentWidth(width);
	const span = (rate: number) => ((RATE_MAX - rate) / RATE_MAX) * segment;
	const attack = { x: span(operator.ar), y: 0 };
	const sustainY = (operator.sl / SUSTAIN_MAX) * height;
	const decay = { x: attack.x + span(operator.dr), y: sustainY };
	const holdEnd = decay.x + width * HOLD_SHARE;
	const release = { x: holdEnd + span(operator.rr), y: height };
	const fallen = operator.sustained
		? sustainY
		: sustainY + ((height - sustainY) * (holdEnd - decay.x)) / Math.max(1, release.x - decay.x);
	return { attack, decay, keyOff: { x: holdEnd, y: fallen }, release };
}

export function envelopeSegmentWidth(width: number): number {
	return (width * (1 - HOLD_SHARE)) / 3;
}

export function rateFromSpan(span: number, width: number): number {
	const rate = Math.round(RATE_MAX * (1 - span / envelopeSegmentWidth(width)));
	return Math.max(0, Math.min(RATE_MAX, rate));
}

export function sustainFromY(y: number, height: number): number {
	return Math.max(0, Math.min(SUSTAIN_MAX, Math.round((y / height) * SUSTAIN_MAX)));
}

function operatorWave(cycles: number, halfSine: boolean): number {
	const value = Math.sin(2 * Math.PI * cycles);
	return halfSine ? Math.max(0, value) : value;
}

/** Two periods of the note once the modulator has decayed to its sustain level */
export function opllWaveform(voice: OpllVoice, sampleCount: number): number[] {
	const { modulator, carrier } = voice;
	const periods = 2;
	const attenuation = voice.level * LEVEL_STEP_DB + modulator.sl * SUSTAIN_STEP_DB;
	const modulatorGain = 10 ** (-attenuation / 20);
	const feedbackDepth =
		voice.feedback === 0 ? 0 : (FEEDBACK_CYCLES / 2) * 2 ** (voice.feedback - FEEDBACK_MAX);
	const wave: number[] = [];
	let previous = 0;
	let beforePrevious = 0;
	// The first pass lets the feedback settle
	for (let index = -sampleCount; index < sampleCount; index++) {
		const cycles = ((index + sampleCount) / sampleCount) * periods;
		const output =
			modulatorGain *
			operatorWave(
				cycles * OPLL_MULTIPLIERS[modulator.mult]! +
					(previous + beforePrevious) * feedbackDepth,
				modulator.halfSine
			);
		beforePrevious = previous;
		previous = output;
		if (index < 0) continue;
		wave.push(
			operatorWave(
				cycles * OPLL_MULTIPLIERS[carrier.mult]! + output * MODULATION_CYCLES,
				carrier.halfSine
			)
		);
	}
	return wave;
}

export function wavePath(wave: readonly number[], width: number, height: number): string {
	const middle = height / 2;
	return wave
		.map((value, index) => {
			const x = (index / (wave.length - 1)) * width;
			return `${index === 0 ? 'M' : 'L'}${x.toFixed(1)} ${(middle - value * middle).toFixed(1)}`;
		})
		.join('');
}
