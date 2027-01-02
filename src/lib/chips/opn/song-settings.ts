import type { ChipSettingsTarget } from '../base/schema';

export const OPN_FM_LEVEL_SETTING = 'fmLevel';
export const OPN_DEFAULT_FM_LEVEL = 100;

export function opnOutputLevel(fmLevel: unknown): number {
	const percent = typeof fmLevel === 'number' ? fmLevel : OPN_DEFAULT_FM_LEVEL;
	return Math.max(0, percent) / 100;
}

export function opnSongOutputLevel(song: Pick<ChipSettingsTarget, 'getSetting'>): number {
	return opnOutputLevel(song.getSetting(OPN_FM_LEVEL_SETTING));
}
