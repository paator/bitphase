import { formatFmMultiplier } from '../ymfm/voice-labels';
import { fmOperatorGain, fmWaveform } from '../ymfm/waveform';
import type { OpllVoice } from './patch';

export const OPLL_RATE_MAX = { ar: 15, dr: 15, rr: 15 };

export const OPLL_MULTIPLIERS = [0.5, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 10, 12, 12, 15, 15];

export function opllMultiplierLabel(mult: number): string {
	return formatFmMultiplier(OPLL_MULTIPLIERS[mult]!);
}

export function opllWaveform(voice: OpllVoice, sampleCount: number): number[] {
	const { modulator, carrier } = voice;
	return fmWaveform(
		{
			operators: [
				{
					multiplier: OPLL_MULTIPLIERS[modulator.mult]!,
					gain: fmOperatorGain(voice.level, modulator.sl),
					modulators: [],
					halfSine: modulator.halfSine
				},
				{
					multiplier: OPLL_MULTIPLIERS[carrier.mult]!,
					gain: 1,
					modulators: [0],
					halfSine: carrier.halfSine
				}
			],
			carriers: [1],
			feedback: voice.feedback
		},
		sampleCount
	);
}
