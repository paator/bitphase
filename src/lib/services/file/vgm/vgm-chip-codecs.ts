import { AY_VGM_CODEC } from './chips/ay-vgm-codec';
import { NES_VGM_CODEC } from './chips/nes-vgm-codec';
import { OPLL_VGM_CODEC } from './chips/opll-vgm-codec';
import { SAA_VGM_CODEC } from './chips/saa-vgm-codec';
import { YM2203_VGM_CODECS } from './chips/ym2203-vgm-codec';
import { vgmCodecScope, type AnyVgmChipCodec } from './vgm-chip-codec';
import type { ChipConfiguration } from '../chip-configuration';

export const VGM_MAX_CHIPS_PER_TYPE = 2;

export const VGM_CHIP_CODECS: readonly AnyVgmChipCodec[] = [
	AY_VGM_CODEC,
	NES_VGM_CODEC,
	SAA_VGM_CODEC,
	OPLL_VGM_CODEC,
	...YM2203_VGM_CODECS
];

export function getVgmChipCodec(scope: string): AnyVgmChipCodec | null {
	return VGM_CHIP_CODECS.find((codec) => vgmCodecScope(codec) === scope) ?? null;
}

export function unsupportedVgmScopes(scopes: Iterable<string>): string[] {
	const missing: string[] = [];
	for (const scope of scopes) {
		if (!getVgmChipCodec(scope) && !missing.includes(scope)) {
			missing.push(scope);
		}
	}
	return missing;
}

export function canExportVgm(config: ChipConfiguration): boolean {
	const present = Object.entries(config).filter(([, count]) => count > 0);
	if (present.length === 0) return false;
	if (unsupportedVgmScopes(present.map(([scope]) => scope)).length > 0) return false;
	return present.every(([, count]) => count <= VGM_MAX_CHIPS_PER_TYPE);
}
