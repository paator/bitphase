import { fmOperatorGain, fmWaveform } from '../ymfm/waveform';
import { opnCarriers, opnModulators } from './algorithm';
import type { OpnInstrument, OpnOperator } from './patch';

export const OPN_RATE_MAX = { ar: 31, dr: 31, sr: 31, rr: 15 };

export function opnOperatorFade({ sr }: Pick<OpnOperator, 'sr'>): number | null {
	return sr === 0 ? null : sr / OPN_RATE_MAX.sr;
}

export function opnWaveform(
	{ algorithm, feedback, operators }: OpnInstrument,
	sampleCount: number
): number[] {
	return fmWaveform(
		{
			operators: operators.map(({ enabled, mult, level, sl }, operator) => ({
				multiplier: mult === 0 ? 0.5 : mult,
				gain: enabled ? fmOperatorGain(level, sl) : 0,
				modulators: opnModulators(algorithm, operator)
			})),
			carriers: opnCarriers(algorithm),
			feedback
		},
		sampleCount
	);
}
