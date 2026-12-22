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
	const types = new Set<string>();
	for (const song of songs) {
		if (song.chipType) {
			types.add(song.chipType);
		}
	}
	return types;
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

export function getOrderedProjectChipTypes(
	chipProcessors: { chip: { type: string } }[]
): string[] {
	const ordered: string[] = [];
	for (const processor of chipProcessors) {
		const type = processor.chip.type;
		if (type && !ordered.includes(type)) ordered.push(type);
	}
	return ordered;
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
