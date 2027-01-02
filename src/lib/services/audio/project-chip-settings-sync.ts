import { getChipByScope } from '../../chips/registry';
import { COMMAND_DELAY_STYLE_FIELD, PROJECT_FIELDS } from '../../models/project-fields';
import { groupBySettingsScope } from '../../models/settings-scope';
import type { Song } from '../../models/song';
import type { AudioService } from './audio-service';

export function syncProjectChipSettingsToAudio(
	audioService: AudioService,
	songs: readonly Song[],
	projectSettings: Record<string, unknown>
): void {
	const commandDelayStyle = songs[0]?.commandDelayStyle;
	for (const { scope, setups } of groupBySettingsScope(songs)) {
		const schema = getChipByScope(scope)?.schema;
		if (!schema) continue;
		const audioSettings = audioService.chipSettings.forScope(scope);
		for (const [key, value] of Object.entries(schema.fixedSettings ?? {})) {
			audioSettings.set(key, value);
		}
		const chipSettings = setups[0]!.settingValues();
		const values: Record<string, unknown> = {
			...(schema.normalizeSettings?.(chipSettings) ?? chipSettings),
			[COMMAND_DELAY_STYLE_FIELD.key]: commandDelayStyle
		};
		const settings = [
			...(schema.settings || []).filter(
				(setting) => setting.group === 'chip' && setting.notifyAudioService
			),
			...PROJECT_FIELDS.filter((setting) => setting.notifyAudioService),
			COMMAND_DELAY_STYLE_FIELD
		];
		for (const setting of settings) {
			const value =
				setting.group === 'project'
					? (projectSettings[setting.key] ?? setting.defaultValue)
					: (values[setting.key] ?? setting.defaultValue);
			if (value !== undefined) {
				audioSettings.set(setting.key, value);
			}
		}
	}
}
