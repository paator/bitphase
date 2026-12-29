import type { Pattern } from '../../models/song';
import type { Chip } from '../../chips/types';
import type { AutoEnvRatio } from '../../chips/base/auto-envelope';

export type AutoEnvelopeFieldInfo = {
	channelIndex: number;
	fieldType?: string;
	fieldKey?: string;
};

export class AutoEnvService {
	static supports(chip: Pick<Chip, 'autoEnvelope'> | null | undefined): boolean {
		return Boolean(chip?.autoEnvelope);
	}

	static applyAutoEnvelopeIfEligible(
		chip: Pick<Chip, 'autoEnvelope'> | null | undefined,
		pattern: Pattern,
		rowIndex: number,
		fieldInfo: AutoEnvelopeFieldInfo | null | undefined,
		tuningTable: number[],
		ratio: AutoEnvRatio,
		enabled: boolean,
		fractional = false
	): Pattern {
		const strategy = chip?.autoEnvelope;
		if (!enabled || !strategy || !fieldInfo || fieldInfo.channelIndex < 0) {
			return pattern;
		}
		const isTriggerField =
			fieldInfo.fieldType === 'note' ||
			(fieldInfo.fieldKey !== undefined &&
				strategy.triggerFieldKeys.includes(fieldInfo.fieldKey));
		if (!isTriggerField) {
			return pattern;
		}
		return (
			strategy.apply(
				pattern,
				rowIndex,
				fieldInfo.channelIndex,
				tuningTable,
				ratio,
				fractional
			) ?? pattern
		);
	}
}
