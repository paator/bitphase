import type { Chip } from '../../chips/types';
import type { ChipProcessor } from '../../chips/base/processor';
import type { Instrument, Song } from '../../models/song';
import { belongsToSong } from '../../utils/song-bank';
import { DEFAULT_CHIP_TYPE } from '../../chips/chip-registration';

export function resolveInstrumentChipType(instrument: Instrument): string {
	return instrument.chipType || DEFAULT_CHIP_TYPE;
}

export function filterInstrumentsForChip(
	instruments: Instrument[],
	chipType: string,
	songIndex?: number
): Instrument[] {
	return instruments.filter(
		(instrument) =>
			resolveInstrumentChipType(instrument) === chipType &&
			belongsToSong(instrument, songIndex)
	);
}

export function getActiveChipTypes(songs: Song[]): Set<string> {
	return new Set(
		songs.flatMap(({ setups }) => setups.flatMap(({ chipType }) => chipType || []))
	);
}

export function filterInstrumentsForActiveChipTypes(
	songs: Song[],
	instruments: Instrument[]
): Instrument[] {
	const activeChipTypes = getActiveChipTypes(songs);
	return instruments.filter((instrument) =>
		activeChipTypes.has(resolveInstrumentChipType(instrument))
	);
}

export function getProjectChips(chipProcessors: readonly Pick<ChipProcessor, 'slots'>[]): Chip[] {
	const chips = chipProcessors.flatMap(({ slots }) =>
		slots.map(({ processor }) => processor.chip)
	);
	return [...new Map(chips.map((chip) => [chip.type, chip])).values()];
}

export function getOrderedProjectChipTypes(
	chipProcessors: readonly Pick<ChipProcessor, 'slots'>[]
): string[] {
	return getProjectChips(chipProcessors).flatMap(({ type }) => type || []);
}

export function resolveInstrumentPreviewChip<T extends { type: string }>(
	chips: T[],
	selectedInstrumentChipType: string | undefined,
	activeChip: T | undefined
): T | undefined {
	const chipType = selectedInstrumentChipType || activeChip?.type;
	if (!chipType) return activeChip;
	return chips.find((chip) => chip.type === chipType) ?? activeChip;
}

export function resolvePaletteChipType(
	selectedChipType: string | undefined,
	activeChipType: string | undefined,
	availableChipTypes: readonly string[]
): string {
	if (selectedChipType && availableChipTypes.includes(selectedChipType)) {
		return selectedChipType;
	}
	if (activeChipType && availableChipTypes.includes(activeChipType)) {
		return activeChipType;
	}
	return availableChipTypes[0] ?? '';
}

export function shouldSyncSelectedChipToActiveEditor(
	lastSyncedEditorIndex: number,
	editorIndex: number
): boolean {
	return lastSyncedEditorIndex >= 0 && lastSyncedEditorIndex !== editorIndex;
}
