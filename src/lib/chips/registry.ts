import type { Chip } from './types';
import type { ChipType } from './chip-registration';
import { chipForScope } from './composite/chip-scope';
import { AY_CHIP } from './ay';
import { NES_CHIP } from './nes';
import { OPLL_CHIP } from './opll';
import { OPN_CHIP } from './opn';
import { SAA_CHIP } from './saa';
import { YM2203_CHIP } from './ym2203';

const CHIPS = {
	ay: AY_CHIP,
	nes: NES_CHIP,
	saa: SAA_CHIP,
	opll: OPLL_CHIP,
	opn: OPN_CHIP,
	ym2203: YM2203_CHIP
} satisfies Record<ChipType, Chip>;

export function getChipByType(chipType: string): Chip | null {
	if (!(chipType in CHIPS)) return null;
	return CHIPS[chipType as ChipType];
}

export function getChipByScope(scope: string): Chip | null {
	return chipForScope(scope, getChipByType);
}

export function getAllChips(): Chip[] {
	return Object.values(CHIPS);
}

export function getConverter(chip: Chip, virtualChannelMap?: Record<number, number>) {
	return chip.createConverter(virtualChannelMap);
}

export function getFormatter(chip: Chip) {
	return chip.createFormatter();
}
