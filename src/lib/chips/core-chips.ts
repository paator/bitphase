import type { Chip } from './types';
import { CHIP_TYPES, type ChipType } from './chip-registration';
import { AY_CHIP } from './ay/core';
import { NES_CHIP } from './nes/core';
import { OPLL_CHIP } from './opll/core';
import { OPN_CHIP } from './opn/core';
import { SAA_CHIP } from './saa/core';
import { chipForScope } from './composite/chip-scope';
import { YM2203_CHIP } from './ym2203/core';

export const CORE_CHIPS = {
	ay: AY_CHIP,
	nes: NES_CHIP,
	saa: SAA_CHIP,
	opll: OPLL_CHIP,
	opn: OPN_CHIP,
	ym2203: YM2203_CHIP
} satisfies Record<ChipType, Chip>;

for (const type of CHIP_TYPES) {
	if (CORE_CHIPS[type].type !== type) {
		throw new Error(`Core chip "${type}" exports type "${CORE_CHIPS[type].type}"`);
	}
}

export function getCoreChipByType(chipType: string): Chip | null {
	if (!(chipType in CORE_CHIPS)) return null;
	return CORE_CHIPS[chipType as ChipType];
}

export function getCoreChipByScope(scope: string): Chip | null {
	return chipForScope(scope, getCoreChipByType);
}
