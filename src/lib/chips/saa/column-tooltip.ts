import type { PatternColumnTooltip } from '../base/column-tooltip';
import { saaEnvelopeColumnTooltip } from './envelope';
import { saaNoiseColumnTooltip } from './noise';

export function saaPatternColumnTooltip(
	fieldKey: string,
	value: number
): PatternColumnTooltip | null {
	if (fieldKey === 'noise0' || fieldKey === 'noise1') {
		const driver = fieldKey === 'noise0' ? 'A' : 'D';
		const rich = saaNoiseColumnTooltip(value, driver);
		return {
			label: `Noise · ${rich.heading}`,
			accentColor: 'var(--color-pattern-noise)',
			rich
		};
	}
	if (fieldKey !== 'env0' && fieldKey !== 'env1') return null;
	const rich = saaEnvelopeColumnTooltip(value);
	return {
		label: `Envelope · ${rich.heading}`,
		accentColor: 'var(--color-pattern-envelope)',
		rich
	};
}
