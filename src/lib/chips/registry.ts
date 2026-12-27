import type { Chip } from './types';
import type { ChipType } from './chip-registration';
import { AY_CHIP } from './ay';
import { NES_CHIP } from './nes';
import { OPLL_CHIP } from './opll';
import { SAA_CHIP } from './saa';

const CHIPS = {
	ay: AY_CHIP,
	nes: NES_CHIP,
	saa: SAA_CHIP,
	opll: OPLL_CHIP
} satisfies Record<ChipType, Chip>;

export function getChipByType(chipType: string): Chip | null {
	if (!(chipType in CHIPS)) return null;
	return CHIPS[chipType as ChipType];
}

export function getAllChips(): Chip[] {
	return Object.values(CHIPS);
}

export function getConverter(chip: Chip) {
	return chip.createConverter();
}

export function getFormatter(chip: Chip) {
	return chip.createFormatter();
}
