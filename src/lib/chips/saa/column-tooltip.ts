import type { PatternColumnTooltip } from '../base/column-tooltip';
import { saaEnvelopeColumnTooltip } from './envelope';
import { saaNoiseColumnTooltip } from './noise';

export const SAA_PATTERN_COLUMN_HOVER_FIELDS = ['env0', 'env1', 'noise0', 'noise1'] as const;

export function saaPatternColumnTooltip(
	fieldKey: string,
	value: number
): PatternColumnTooltip | null {
	if (fieldKey === 'noise0' || fieldKey === 'noise1') {
		const driver = fieldKey === 'noise0' ? 'A' : 'D';
		const group = fieldKey === 'noise0' ? 'A-C' : 'D-F';
		const rich = saaNoiseColumnTooltip(value, driver);
		return {
			label: `Noise ${group} · ${rich.heading}`,
			accentColor: 'var(--color-pattern-noise)',
			rich
		};
	}
	if (fieldKey !== 'env0' && fieldKey !== 'env1') return null;
	const rich = saaEnvelopeColumnTooltip(value);
	const channel = fieldKey === 'env0' ? 'C' : 'F';
	return {
		label: `Envelope ${channel} · ${rich.heading}`,
		accentColor: 'var(--color-pattern-envelope)',
		rich
	};
}
