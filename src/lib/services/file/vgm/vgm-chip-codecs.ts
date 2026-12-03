import { AY_VGM_CODEC } from './chips/ay-vgm-codec';
import { NES_VGM_CODEC } from './chips/nes-vgm-codec';
import { SAA_VGM_CODEC } from './chips/saa-vgm-codec';
import type { AnyVgmChipCodec } from './vgm-chip-codec';
import { chipCount, type ChipConfiguration } from '../chip-configuration';

export const VGM_MAX_CHIPS_PER_TYPE = 2;

export const VGM_CHIP_CODECS: readonly AnyVgmChipCodec[] = [
	AY_VGM_CODEC,
	NES_VGM_CODEC,
	SAA_VGM_CODEC
];

export function getVgmChipCodec(chipType: string): AnyVgmChipCodec | null {
	return VGM_CHIP_CODECS.find((codec) => codec.chipType === chipType) ?? null;
}

export function canExportVgm(config: ChipConfiguration): boolean {
	const counts = VGM_CHIP_CODECS.map((codec) => chipCount(config, codec.chipType));
	return (
		counts.every((count) => count <= VGM_MAX_CHIPS_PER_TYPE) &&
		counts.some((count) => count > 0)
	);
}
