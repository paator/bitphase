import { DEFAULT_CHIP_TYPE, type ChipType } from '../../../chips/chip-registration';
import type { Project } from '../../../models/project';
import { AY_FORMAT_CHIP_TYPE } from '../ay/ay-export-utils';
import { chipCount, totalChipCount, type ChipConfiguration } from '../chip-configuration';

export const NSF_CHIP_POLICY_ERROR = 'NSF export supports one NES chip and one AY chip';

export const NSF_NES_CHIP: ChipType = 'nes';
export const NSF_AY_CHIP: ChipType = AY_FORMAT_CHIP_TYPE;

const NSF_CHIP_LIMIT = 1;

export function matchesNsfChipPolicy(config: ChipConfiguration): boolean {
	const ay = chipCount(config, NSF_AY_CHIP);
	const nes = chipCount(config, NSF_NES_CHIP);
	const allowed = ay + nes;
	return (
		allowed >= 1 &&
		ay <= NSF_CHIP_LIMIT &&
		nes <= NSF_CHIP_LIMIT &&
		totalChipCount(config) === allowed
	);
}

export function resolveNsfSongIndices(songs: Project['songs']): {
	nesIndex: number | null;
	ayIndex: number | null;
} {
	let nesIndex: number | null = null;
	let ayIndex: number | null = null;
	for (let index = 0; index < songs.length; index++) {
		const song = songs[index];
		if (!song) continue;
		const chip = song.chipType || DEFAULT_CHIP_TYPE;
		if (chip === NSF_NES_CHIP) {
			if (nesIndex != null) throw new Error(NSF_CHIP_POLICY_ERROR);
			nesIndex = index;
		} else if (chip === NSF_AY_CHIP) {
			if (ayIndex != null) throw new Error(NSF_CHIP_POLICY_ERROR);
			ayIndex = index;
		} else {
			throw new Error(NSF_CHIP_POLICY_ERROR);
		}
	}
	if (nesIndex == null && ayIndex == null) {
		throw new Error(NSF_CHIP_POLICY_ERROR);
	}
	return { nesIndex, ayIndex };
}
