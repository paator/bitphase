export const EFFECT_COLOR = {
	code: 'var(--color-pattern-effect)',
	delay: 'var(--color-pattern-envelope)',
	parameter: 'var(--color-pattern-note)',
	literal: 'var(--color-app-text-muted)',
	table: 'var(--color-pattern-table)'
} as const;

export type EffectFormatSegment = { char: string; color: string };

export function effectFormatSegments(value: string): EffectFormatSegment[] {
	const chars = value.split('');
	const at = (index: number) => chars[index] ?? '';
	if (value.length === 4 && value[2] === 'T') {
		return [
			{ char: at(0), color: EFFECT_COLOR.code },
			{ char: at(1), color: EFFECT_COLOR.delay },
			{ char: at(2), color: EFFECT_COLOR.literal },
			{ char: at(3), color: EFFECT_COLOR.parameter }
		];
	}
	if (value.length === 4) {
		return [
			{ char: at(0), color: EFFECT_COLOR.code },
			{ char: at(1), color: EFFECT_COLOR.delay },
			{ char: at(2), color: EFFECT_COLOR.parameter },
			{ char: at(3), color: EFFECT_COLOR.parameter }
		];
	}
	return [{ char: value, color: 'var(--color-app-text-secondary)' }];
}
