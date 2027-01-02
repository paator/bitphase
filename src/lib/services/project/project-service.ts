import { CommandDelayStyle } from '../../models/command-delay-style';
import { Project } from '../../models/project';
import type { ChipSetup } from '../../models/chip-setup';
import { groupBySettingsScope, type SettingsGroup } from '../../models/settings-scope';
import { Song } from '../../models/song';
import type { Chip } from '../../chips/types';
import type { AudioService } from '../audio/audio-service';
import { applySchemaDefaults, type ChipSchema } from '../../chips/base/schema';
import { copyChipSettings, normalizeChipSettingsRecord } from '../../chips/base/chip-settings';
import { syncLinkedSettings } from '../../chips/composite/linked-settings';
import { getChipByScope, getChipByType } from '../../chips/registry';
import { groupBy } from '../../utils/group-by';
import { DEFAULT_CHIP_TYPE } from '../../chips/chip-registration';

function isSameTable(left: readonly number[], right: readonly number[]): boolean {
	return left.length === right.length && left.every((value, index) => value === right[index]);
}

export class ProjectService {
	constructor(private audioService: AudioService) {}

	createNewProject(): Project {
		return new Project();
	}

	async resetProject(): Promise<Project> {
		this.audioService.clearChipProcessors();
		return this.createNewProject();
	}

	async createNewSong(chip: Chip, existingSongs: readonly Song[] = []): Promise<Song> {
		const newSong = new Song(chip.schema);
		newSong.chipType = chip.type;
		newSong.commandDelayStyle =
			existingSongs[0]?.commandDelayStyle ?? CommandDelayStyle.Bitphase;
		for (const setup of newSong.setups) this.applySetupDefaults(setup, setup.getSchema()!);
		if (existingSongs.length > 0) {
			newSong.defaultPatternLength = existingSongs[0].defaultPatternLength;
		}
		for (const setup of newSong.setups) this.syncFromPeer(setup, existingSongs);
		if (existingSongs.length > 0 && existingSongs[0].interruptFrequency > 0) {
			newSong.setInterruptFrequency(existingSongs[0].interruptFrequency);
		}
		await this.audioService.addChipProcessor(chip);
		return newSong;
	}

	async restoreChipProcessorsForSongs(songs: readonly Pick<Song, 'chipType'>[]): Promise<void> {
		this.audioService.clearChipProcessors();
		for (const { chipType } of songs) {
			const chip =
				getChipByType(chipType || DEFAULT_CHIP_TYPE) ?? getChipByType(DEFAULT_CHIP_TYPE)!;
			await this.audioService.addChipProcessor(chip);
		}
	}

	private syncFromPeer(target: ChipSetup, existingSongs: readonly Song[]): void {
		const peer = existingSongs
			.flatMap(({ setups }) => setups)
			.find(({ settingsScope }) => settingsScope === target.settingsScope);
		if (!peer) return;

		copyChipSettings(peer, target, target.getSchema()?.settings ?? []);
		target.tuningTable = [...peer.tuningTable];
	}

	static shareInterruptFrequency(songs: readonly Song[], frequency: number): void {
		if (!(frequency > 0)) return;
		for (const song of songs) song.setInterruptFrequency(frequency);
	}

	static ensureChipSettingsConsistency(songs: readonly Song[]): void {
		if (songs.length === 0) return;

		ProjectService.shareInterruptFrequency(songs, songs[0].interruptFrequency);
		syncLinkedSettings(songs);

		for (const group of groupBySettingsScope(songs)) {
			if (group.setups.length > 1) ProjectService.shareSettings(group);
		}
		ProjectService.shareDefaultPatternLength(songs);
	}

	private static shareDefaultPatternLength(songs: readonly Song[]): void {
		for (const songsOfChip of groupBy(songs, ({ chipType }) => chipType).values()) {
			for (const song of songsOfChip) {
				song.defaultPatternLength = songsOfChip[0]!.defaultPatternLength;
			}
		}
	}

	private static shareSettings({ scope, setups }: SettingsGroup): void {
		const schema = getChipByScope(scope)?.schema;
		if (!schema) return;

		const [source, ...targets] = setups as [ChipSetup, ...ChipSetup[]];
		for (const target of targets) {
			for (const { key } of schema.settings ?? []) {
				const value = source.getSetting(key);
				if (value !== undefined) target.setSetting(key, value);
			}
			if (schema.normalizeSettings) {
				target.applySettings(normalizeChipSettingsRecord(schema, target.settingValues()));
			}
		}

		if (!schema.resolveTuningTable) return;
		const table = schema.resolveTuningTable(source.settingValues());
		for (const setup of setups) {
			if (!isSameTable(setup.tuningTable, table)) setup.tuningTable = table;
		}
	}

	private applySetupDefaults(setup: ChipSetup, schema: ChipSchema): void {
		applySchemaDefaults(setup, schema);
		if (schema.resolveTuningTable) {
			setup.tuningTable = schema.resolveTuningTable(setup.settingValues());
		} else if (schema.defaultTuningTable) {
			setup.tuningTable = schema.defaultTuningTable;
		}
		if (schema.defaultChipVariant !== undefined) {
			setup.chipVariant = schema.defaultChipVariant;
		}
	}
}
