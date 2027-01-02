import { formatFmMultiplier } from '../ymfm/voice-labels';
import { OPN_DETUNE_MAX } from './patch';

export const OPN_CARRIER_COLOR = 'var(--color-pattern-note)';
export const OPN_MODULATOR_COLOR = 'var(--color-pattern-effect)';
export const OPN_LEVEL_STEP_DB = 0.75;
export const OPN_DETUNE_OVERRIDE_MAX = OPN_DETUNE_MAX * 2;

export const OPN_SSG_EG_SHAPES = [
	'Off',
	'Repeat down',
	'Down once',
	'Down and up',
	'Down, then loud',
	'Repeat up',
	'Up, then loud',
	'Up and down',
	'Up once'
];

export function opnMultiplierLabel(mult: number): string {
	return formatFmMultiplier(mult === 0 ? 0.5 : mult);
}

export function opnLevelLabel(level: number): string {
	return level === 0 ? '0 dB' : `-${level * OPN_LEVEL_STEP_DB} dB`;
}

export function opnDetuneLabel(override: number): string {
	const detune = override - OPN_DETUNE_MAX;
	return detune > 0 ? `+${detune}` : String(detune);
}

export function opnSsgEgLabel(mode: number): string {
	return OPN_SSG_EG_SHAPES[mode] ?? OPN_SSG_EG_SHAPES[0]!;
}
