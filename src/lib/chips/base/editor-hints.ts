import type { Song } from '../../models/song';
import type { EffectStatusHint } from './effect-status';
import type { PatternColumnTooltip } from './column-tooltip';

export type DescribableEffect = {
	effect: number;
	delay: number;
	parameter?: number;
	tableIndex?: number;
};

export interface ChipEditorHints {
	describeEffect?: (effect: DescribableEffect) => string | null;
	displayEffect?: (value: unknown) => unknown;
	listEffectStatusHints?: () => EffectStatusHint[];
	patternColumnTooltip?: (
		fieldKey: string,
		value: number,
		song?: Song
	) => PatternColumnTooltip | null;
	patternColumnHelp?: (fieldKey: string) => string | null;
	describePatternRowField?: (fieldKey: string, value: unknown, song?: Song) => string | null;
}
