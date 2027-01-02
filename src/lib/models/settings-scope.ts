import { groupBy } from '../utils/group-by';
import type { ChipSetup } from './chip-setup';
import type { Song } from './song';

export type SettingsGroup = {
	scope: string;
	chipType: string;
	setups: ChipSetup[];
};

export function settingsScopesOf(songs: readonly Song[]): string[] {
	return songs.flatMap(({ setups }) =>
		setups.flatMap(({ settingsScope }) => settingsScope ?? [])
	);
}

export function groupBySettingsScope(songs: readonly Song[]): SettingsGroup[] {
	const setups = songs.flatMap((song) => song.setups.filter(({ chipType }) => chipType));
	return [...groupBy(setups, ({ settingsScope }) => settingsScope!)].map(
		([scope, setupsInScope]) => ({
			scope,
			chipType: setupsInScope[0]!.chipType!,
			setups: setupsInScope
		})
	);
}
