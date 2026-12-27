import type { Chip } from '../types';
import {
	listGeneralEffectStatusHints,
	listPatternEffectStatusSections,
	type EffectStatusSection
} from '../base/effect-status';
import { PT3_ENVELOPE_SLIDE_HINTS } from './effects';
import { pt3EffectStatusHint } from './pt3-effect-commands';

const PT3_GENERAL_FORMATS = new Set(['1XYZ', '2XYZ', 'PXYZ', '4.XY', '5.XY', '6.XY', 'S.XY']);

/** The effects that the open project can use, as its pattern editor names them. */
export function patternEffectSections(
	chips: Array<Pick<Chip, 'name' | 'type' | 'hints'>>,
	pt3Mode: boolean
): EffectStatusSection[] {
	if (!pt3Mode) return listPatternEffectStatusSections(chips);
	const general = listGeneralEffectStatusHints().filter(({ format }) =>
		PT3_GENERAL_FORMATS.has(format)
	);
	return [
		{
			id: 'pt3',
			title: 'PT3 Effects',
			hints: [...general.map(pt3EffectStatusHint), ...PT3_ENVELOPE_SLIDE_HINTS]
		}
	];
}
