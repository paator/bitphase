import type { ChipSettingsTarget } from '../base/schema';

export const PT3_MODE_SETTING = 'pt3Mode';

const DEFAULT_STEREO_LAYOUT = 'ABC';
const YM_MIN_CHIP_FREQUENCY = 2_000_000;

type AySettingsSource = Pick<ChipSettingsTarget, 'getSetting'>;

type AyChipSource = AySettingsSource & { chipVariant?: string; chipFrequency?: number };

export interface AyStereoSettings {
	stMixing: boolean;
	stereoLayout: string;
}

export function ayStMixing(song: AySettingsSource): boolean {
	return song.getSetting('stMixing') === true;
}

export function ayStereoSettings(song: AySettingsSource): AyStereoSettings {
	const stereoLayout = song.getSetting('stereoLayout');
	return {
		stMixing: ayStMixing(song),
		stereoLayout: typeof stereoLayout === 'string' ? stereoLayout : DEFAULT_STEREO_LAYOUT
	};
}

export function ayIsYmChip(song: AyChipSource, defaultChipFrequency: number): boolean {
	return (
		ayStMixing(song) ||
		song.chipVariant === 'YM' ||
		(song.chipFrequency ?? defaultChipFrequency) >= YM_MIN_CHIP_FREQUENCY
	);
}
