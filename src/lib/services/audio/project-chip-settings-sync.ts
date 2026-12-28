import { getChipByType } from '../../chips/registry';
import { COMMAND_DELAY_STYLE_FIELD, PROJECT_FIELDS } from '../../models/project-fields';
import type { Song } from '../../models/song';
import type { AudioService } from './audio-service';

export function syncProjectChipSettingsToAudio(
	audioService: AudioService,
	songs: readonly Song[],
	projectSettings: Record<string, unknown>
): void {
	const grouped = new Map<string, Song[]>();
	for (const song of songs) {
		if (!song.chipType) continue;
		const songsOfType = grouped.get(song.chipType);
		if (songsOfType) songsOfType.push(song);
		else grouped.set(song.chipType, [song]);
	}

	for (const [chipType, songsOfType] of grouped) {
		if (songsOfType.length === 0) continue;
		const chip = getChipByType(chipType);
		if (!chip) continue;
		const firstSong = songsOfType[0] as unknown as Record<string, unknown>;
		const normalizedSong = chip.schema.normalizeSettings?.(firstSong) ?? firstSong;
		const settings = [
			...(chip.schema.settings || []).filter(
				(setting) => setting.group === 'chip' && setting.notifyAudioService
			),
			...PROJECT_FIELDS.filter((setting) => setting.notifyAudioService),
			COMMAND_DELAY_STYLE_FIELD
		];
		for (const setting of settings) {
			const value =
				setting.group === 'project'
					? (projectSettings[setting.key] ?? setting.defaultValue)
					: (normalizedSong[setting.key] ?? setting.defaultValue);
			if (value !== undefined) {
				audioService.chipSettings.forChip(chipType).set(setting.key, value);
			}
		}
	}
}
