import { describe, expect, it } from 'vitest';
import { AY_CHIP_SCHEMA } from '../../../../src/lib/chips/ay/schema';
import type {
	ProjectDiff,
	ProjectHistoryEntry,
	ProjectHistoryMetadata
} from '../../../../src/lib/models/history';
import { NoteName, Pattern, Song } from '../../../../src/lib/models/song';
import {
	commitVirtualChannelLayout,
	insertPatternRowAcrossSongs,
	removePatternRowAcrossSongs,
	resizeSongPattern,
	type PatternDocument
} from '../../../../src/lib/services/pattern/pattern-edit-session';

function memoryDocument(songs: Pattern[][]): PatternDocument & {
	recorded: ProjectHistoryMetadata[];
	diffs: ProjectDiff[];
	events: string[];
} {
	let current = songs.map((patterns) => [...patterns]);
	const recorded: ProjectHistoryMetadata[] = [];
	const diffs: ProjectDiff[] = [];
	const events: string[] = [];
	return {
		recorded,
		diffs,
		events,
		songPatterns: () => current,
		replaceSongPatterns(songIndex, patterns) {
			events.push('replace');
			current = current.map((patternsForSong, index) =>
				index === songIndex ? patterns : patternsForSong
			);
		},
		record(metadata, nextDiffs) {
			events.push('record');
			recorded.push(metadata);
			diffs.push(...nextDiffs);
			return { metadata } as ProjectHistoryEntry;
		},
		recordCoalesced(_key, metadata) {
			recorded.push(metadata);
		},
		setDiff(path, before, after): ProjectDiff {
			return { kind: 'set', path, before, after };
		},
		virtualChannelLayout() {
			events.push('read-layout');
			return { virtualChannelMap: { 0: 0 }, virtualChannelRoles: {} };
		},
		applyVirtualChannelLayout() {
			events.push('apply-layout');
		}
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
		first.patterns[0].channels[0].rows[0].note.name = NoteName.C;
		second.patterns[0].channels[0].rows[1].note.name = NoteName.D;
		const document = memoryDocument([first.patterns, second.patterns]);
		const inserted = insertPatternRowAcrossSongs(document, 0, 0, () => AY_CHIP_SCHEMA, {
			songIndex: 0,
			row: 0,
			column: 0
		});
		expect(inserted).toBe(true);
		expect(document.recorded[0]?.type).toBe('pattern.insertRow');
		expect(document.events.indexOf('record')).toBeLessThan(document.events.indexOf('replace'));
		expect(document.diffs.map((diff) => diff.path)).toEqual([
			['patterns', 0, 0],
			['patterns', 1, 0]
		]);
		expect(document.diffs[0]?.before).toBe(first.patterns[0]);
		expect(document.diffs[1]?.before).toBe(second.patterns[0]);
		expect(document.songPatterns()[0]?.[0]).toBe(document.diffs[0]?.after);
		expect(document.songPatterns()[1]?.[0]).toBe(document.diffs[1]?.after);
		expect(document.songPatterns()).toHaveLength(2);
	});

	it('removes the same row and keeps the original pattern as the undo before-state', () => {
		const song = new Song(AY_CHIP_SCHEMA);
		const original = song.patterns[0];
		original.channels[0].rows[0].note.name = NoteName.E;
		const document = memoryDocument([song.patterns]);
		expect(
			removePatternRowAcrossSongs(document, original.id, 0, () => AY_CHIP_SCHEMA, {
				songIndex: 0
			})
		).toBe(true);
		expect(document.diffs[0]?.path).toEqual(['patterns', 0, 0]);
		expect(document.diffs[0]?.before).toBe(original);
		expect(document.songPatterns()[0]?.[0]).toBe(document.diffs[0]?.after);
		expect(document.songPatterns()[0]?.[0]).not.toBe(original);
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

	it('records a virtual-channel layout before applying it', () => {
		const pattern = new Pattern(0, 16, AY_CHIP_SCHEMA);
		const document = memoryDocument([[pattern]]);
		commitVirtualChannelLayout(
			document,
			0,
			[pattern],
			{ updatedMap: { 0: 1 }, updatedPatterns: [pattern], updatedRoles: { 0: { 0: 'tone' } } },
			{ songIndex: 0 }
		);
		expect(document.events).toEqual(['read-layout', 'record', 'apply-layout', 'replace']);
		expect(document.diffs.map((diff) => diff.path)).toEqual([
			['songs', 0, 'virtualChannelMap'],
			['songs', 0, 'virtualChannelRoles'],
			['patterns', 0]
		]);
		expect(document.diffs[0]?.before).toEqual({ 0: 0 });
		expect(document.diffs[0]?.after).toEqual({ 0: 1 });
	});
});
