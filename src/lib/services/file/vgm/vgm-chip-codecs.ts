import { AY_VGM_CODEC } from './chips/ay-vgm-codec';
import { NES_VGM_CODEC } from './chips/nes-vgm-codec';
import { OPLL_VGM_CODEC } from './chips/opll-vgm-codec';
import { SAA_VGM_CODEC } from './chips/saa-vgm-codec';
import type { AnyVgmChipCodec } from './vgm-chip-codec';
import type { ChipConfiguration } from '../chip-configuration';

export const VGM_MAX_CHIPS_PER_TYPE = 2;

export const VGM_CHIP_CODECS: readonly AnyVgmChipCodec[] = [
	AY_VGM_CODEC,
	NES_VGM_CODEC,
	SAA_VGM_CODEC,
	OPLL_VGM_CODEC
];

export function getVgmChipCodec(chipType: string): AnyVgmChipCodec | null {
	return VGM_CHIP_CODECS.find((codec) => codec.chipType === chipType) ?? null;
}

export function unsupportedVgmChipTypes(chipTypes: Iterable<string>): string[] {
	const missing: string[] = [];
	for (const chipType of chipTypes) {
		if (!getVgmChipCodec(chipType) && !missing.includes(chipType)) {
			missing.push(chipType);
		}
	}
	return missing;
}

export function canExportVgm(config: ChipConfiguration): boolean {
	const present = Object.entries(config).filter(([, count]) => count > 0);
	if (present.length === 0) return false;
	if (unsupportedVgmChipTypes(present.map(([type]) => type)).length > 0) return false;
	return present.every(([, count]) => count <= VGM_MAX_CHIPS_PER_TYPE);
}
