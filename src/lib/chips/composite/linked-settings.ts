import type { ChipSetup } from '../../models/chip-setup';
import type { Song } from '../../models/song';
import { getCoreChipByType } from '../core-chips';

export type LinkedSettingUpdate = { setup: ChipSetup; key: string; value: unknown };

function convertSetting(value: unknown, convert?: (value: number) => number): unknown {
	return convert && typeof value === 'number' ? convert(value) : value;
}

function linkedSettingsOf(song: Song) {
	return getCoreChipByType(song.chipType ?? '')?.linkedSettings ?? [];
}

export function linkedSettingUpdates(
	song: Song,
	source: ChipSetup,
	key: string,
	value: unknown
): LinkedSettingUpdate[] {
	return linkedSettingsOf(song).flatMap(({ from, to, convert, mutual, ...link }) => {
		if (link.key !== key) return [];
		if (source === song.part(from)) {
			return [{ setup: song.part(to)!, key, value: convertSetting(value, convert) }];
		}
		return mutual && source === song.part(to) ? [{ setup: song.part(from)!, key, value }] : [];
	});
}

export function syncLinkedSettings(songs: readonly Song[]): void {
	for (const song of songs) {
		for (const { key, from } of linkedSettingsOf(song)) {
			const source = song.part(from)!;
			for (const { setup, value } of linkedSettingUpdates(
				song,
				source,
				key,
				source.getSetting(key)
			)) {
				if (value !== undefined) setup.changeSetting(key, value);
			}
		}
	}
}
