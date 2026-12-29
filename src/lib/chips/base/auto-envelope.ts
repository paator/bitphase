import type { Pattern } from '../../models/song';

export interface AutoEnvRatio {
	numerator: number;
	denominator: number;
	label?: string;
}

export interface AutoEnvelopeStrategy {
	readonly triggerFieldKeys: readonly string[];
	apply(
		pattern: Pattern,
		rowIndex: number,
		channelIndex: number,
		tuningTable: number[],
		ratio: AutoEnvRatio,
		fractional?: boolean
	): Pattern | null;
}
