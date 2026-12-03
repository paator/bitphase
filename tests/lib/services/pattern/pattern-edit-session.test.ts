import { describe, expect, it } from 'vitest';
import { AY_CHIP_SCHEMA } from '../../../../src/lib/chips/ay/schema';
import type { ProjectDiff, ProjectHistoryMetadata } from '../../../../src/lib/models/history';
import { Pattern, Song } from '../../../../src/lib/models/song';
import {
	insertPatternRowAcrossSongs,
	resizeSongPattern,
	type PatternDocument
} from '../../../../src/lib/services/pattern/pattern-edit-session';

function memoryDocument(songs: Pattern[][]): PatternDocument & { recorded: ProjectHistoryMetadata[] } {
	let current = songs.map((patterns) => [...patterns]);
	const recorded: ProjectHistoryMetadata[] = [];
	return {
		recorded,
		songPatterns: () => current,
		replaceSongPatterns(songIndex, patterns) {
			current = current.map((patternsForSong, index) =>
				index === songIndex ? patterns : patternsForSong
			);
		},
		record(metadata) {
			recorded.push(metadata);
			return null;
		},
		recordCoalesced(_key, metadata) {
			recorded.push(metadata);
		},
		setDiff(path, before, after): ProjectDiff {
			return { kind: 'set', path, before, after };
		},
		diffPatterns(): ProjectDiff[] {
			return [{ kind: 'set', path: ['patterns'], before: null, after: null }];
		},
		touchSongs() {}
	};
}

describe('pattern edit session', () => {
	it('resizes one pattern and records the edit', () => {
		const song = new Song(AY_CHIP_SCHEMA);
		const pattern = song.patterns[0];
		const document = memoryDocument([song.patterns]);
		const resized = resizeSongPattern(
			document,
			0,
			song.patterns,
			pattern,
			32,
			AY_CHIP_SCHEMA,
			{ songIndex: 0, row: 10, column: 1 }
		);
		expect(resized?.length).toBe(32);
		expect(document.songPatterns()[0]?.[0]?.length).toBe(32);
		expect(document.recorded[0]?.type).toBe('pattern.resize');
		expect(document.recorded[0]?.afterSelection?.row).toBe(10);
	});

	it('inserts the same row in every song that has the pattern', () => {
		const first = new Song(AY_CHIP_SCHEMA);
		const second = new Song(AY_CHIP_SCHEMA);
		const document = memoryDocument([first.patterns, second.patterns]);
		const inserted = insertPatternRowAcrossSongs(document, 0, 0, () => AY_CHIP_SCHEMA, {
			songIndex: 0,
			row: 0,
			column: 0
		});
		expect(inserted).toBe(true);
		expect(document.recorded[0]?.type).toBe('pattern.insertRow');
		expect(document.songPatterns()).toHaveLength(2);
		expect(document.songPatterns()[0]?.[0]).not.toBe(first.patterns[0]);
		expect(document.songPatterns()[1]?.[0]).not.toBe(second.patterns[0]);
	});

	it('leaves the document alone when the length is unchanged', () => {
		const pattern = new Pattern(0, 16, AY_CHIP_SCHEMA);
		const document = memoryDocument([[pattern]]);
		expect(
			resizeSongPattern(document, 0, [pattern], pattern, 16, AY_CHIP_SCHEMA, { songIndex: 0 })
		).toBeNull();
		expect(document.recorded).toEqual([]);
		expect(document.songPatterns()[0]?.[0]).toBe(pattern);
	});
});
