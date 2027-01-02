import { AY_CHIP } from '../ay';
import { withPartChips } from '../composite/chip';
import { OPN_CHIP } from '../opn';
import type { Chip } from '../types';
import { YM2203_CHIP as YM2203_CHIP_CORE } from './core';

const PART_EDITORS: readonly Chip[] = [OPN_CHIP, AY_CHIP];

export const YM2203_CHIP = withPartChips(
	YM2203_CHIP_CORE,
	YM2203_CHIP_CORE.parts!.map(({ chip: { name, schema } }, index) => ({
		...PART_EDITORS[index]!,
		name,
		schema
	}))
);
