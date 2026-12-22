export interface SongBankItem {
	songIndex?: number;
}

export function belongsToSong(item: SongBankItem, songIndex: number | undefined): boolean {
	return songIndex === undefined || item.songIndex === undefined || item.songIndex === songIndex;
}

export function itemsForSong<T extends SongBankItem>(
	items: readonly T[],
	songIndex: number | undefined
): T[] {
	return items.filter((item) => belongsToSong(item, songIndex));
}

export function hasSongBanks(items: readonly SongBankItem[]): boolean {
	return items.some((item) => item.songIndex !== undefined);
}

export function replaceSongBank<T extends SongBankItem>(
	items: readonly T[],
	songIndex: number,
	replacement: readonly T[]
): T[] {
	return [
		...items.filter((item) => (item.songIndex ?? 0) < songIndex),
		...replacement.map((item) => Object.assign(item, { songIndex })),
		...items.filter((item) => (item.songIndex ?? 0) > songIndex)
	];
}

export function removeSongBank<T extends SongBankItem>(
	items: readonly T[],
	songIndex: number
): T[] {
	const kept = items.filter((item) => item.songIndex !== songIndex);
	for (const item of kept) {
		if (item.songIndex !== undefined && item.songIndex > songIndex) item.songIndex--;
	}
	return kept;
}

export function shareSongBank<T extends SongBankItem>(items: readonly T[]): T[] {
	return items.map((item) => Object.assign(item, { songIndex: undefined }));
}
