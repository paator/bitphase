import type { ChipSetup } from '../../models/chip-setup';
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
		setup?: ChipSetup
	) => PatternColumnTooltip | null;
	patternColumnHelp?: (fieldKey: string) => string | null;
	describePatternRowField?: (
		fieldKey: string,
		value: unknown,
		setup?: ChipSetup
	) => string | null;
}
