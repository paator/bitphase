import type { ChipSchema } from '../../chips/base/schema';
import {
	MAX_CHANNEL_EFFECT_COLUMNS,
	MIN_CHANNEL_EFFECT_COLUMNS,
	resolveChannelEffectColumnCount,
	schemaHasChannelEffects
} from '../../chips/base/channel-effect-columns';
import type {
	ProjectDiff,
	ProjectHistoryEntry,
	ProjectHistoryMetadata,
	ProjectHistoryPath,
	ProjectHistorySelection
} from '../../models/history';
import type { Pattern, Song } from '../../models/song';
import { cloneVirtualChannelRoles, type VirtualChannelRoleMap } from '../../models/virtual-channels';
import { projectStore } from '../../stores/project.svelte';
import { PatternService } from './pattern-service';

export interface PatternDocument {
	songPatterns(): Pattern[][];
	replaceSongPatterns(songIndex: number, patterns: Pattern[]): void;
	record(metadata: ProjectHistoryMetadata, diffs: ProjectDiff[]): ProjectHistoryEntry | null;
	recordCoalesced(key: string, metadata: ProjectHistoryMetadata, diffs: ProjectDiff[]): void;
	setDiff(path: ProjectHistoryPath, before: unknown, after: unknown): ProjectDiff;
	diffPatterns(before: Pattern[][]): ProjectDiff[];
	touchSongs(): void;
}

export interface VirtualChannelLayoutChange {
	updatedMap: Record<number, number>;
	updatedPatterns: Pattern[];
	updatedRoles: VirtualChannelRoleMap;
}

export function projectPatternDocument(): PatternDocument {
	return {
		songPatterns: () => projectStore.patterns,
		replaceSongPatterns: (songIndex, patterns) => projectStore.updatePatterns(songIndex, patterns),
		record: (metadata, diffs) => projectStore.recordHistory(metadata, diffs),
		recordCoalesced: (key, metadata, diffs) =>
			projectStore.recordCoalescedHistory(key, metadata, diffs),
		setDiff: (path, before, after) => projectStore.createSetDiff(path, before, after),
		diffPatterns: (before) => projectStore.diffPatterns(before),
		touchSongs: () => projectStore.touchSongs()
	};
}

function patternHistoryPath(
	songIndex: number,
	patterns: Pattern[],
	pattern: Pattern
): ProjectHistoryPath {
	const patternIndex = patterns.findIndex((item) => item.id === pattern.id);
	return patternIndex >= 0 ? ['patterns', songIndex, patternIndex] : ['patterns', songIndex];
}

export function recordPatternReplacement(
	document: PatternDocument,
	songIndex: number,
	patterns: Pattern[],
	before: Pattern,
	after: Pattern,
	selection: ProjectHistorySelection,
	bulk = false
): void {
	const metadata: ProjectHistoryMetadata = {
		type: bulk ? 'pattern.bulkEdit' : 'pattern.edit',
		label: bulk ? `Bulk edit pattern ${before.id}` : `Edit pattern ${before.id}`,
		affectedDomains: ['patterns'],
		beforeSelection: selection,
		afterSelection: selection
	};
	const diffs = [document.setDiff(patternHistoryPath(songIndex, patterns, before), before, after)];
	if (bulk) {
		document.record(metadata, diffs);
		return;
	}
	document.recordCoalesced(
		`pattern.edit:${songIndex}:${before.id}:${selection.row ?? -1}:${selection.column ?? -1}`,
		metadata,
		diffs
	);
}

export function commitPatternReplacements(
	document: PatternDocument,
	songIndex: number,
	replacements: Iterable<{ before: Pattern; after: Pattern }>,
	metadata: ProjectHistoryMetadata
): ProjectHistoryEntry | null {
	let patterns = document.songPatterns()[songIndex] ?? [];
	const diffs: ProjectDiff[] = [];
	for (const { before, after } of replacements) {
		if (before === after) continue;
		const patternIndex = patterns.findIndex((item) => item.id === before.id);
		if (patternIndex < 0) continue;
		diffs.push(document.setDiff(['patterns', songIndex, patternIndex], before, after));
		patterns = PatternService.updatePatternInArray(patterns, after);
	}
	if (diffs.length === 0) return null;
	const entry = document.record(metadata, diffs);
	document.replaceSongPatterns(songIndex, patterns);
	return entry;
}

export function resizeSongPattern(
	document: PatternDocument,
	songIndex: number,
	patterns: Pattern[],
	pattern: Pattern,
	newLength: number,
	schema: ChipSchema | undefined,
	selection: ProjectHistorySelection
): Pattern | null {
	if (newLength < 1 || newLength > 256 || newLength === pattern.length) return null;
	const resized = PatternService.resizePattern(pattern, newLength, schema);
	document.record(
		{
			type: 'pattern.resize',
			label: `Resize pattern ${pattern.id}`,
			affectedDomains: ['patterns'],
			beforeSelection: selection,
			afterSelection: { ...selection, row: Math.min(selection.row ?? 0, resized.length - 1) }
		},
		[document.setDiff(patternHistoryPath(songIndex, patterns, pattern), pattern, resized)]
	);
	document.replaceSongPatterns(songIndex, PatternService.updatePatternInArray(patterns, resized));
	return resized;
}

export function changeEffectColumnCount(
	document: PatternDocument,
	input: {
		songIndex: number;
		patterns: Pattern[];
		pattern: Pattern;
		channelIndex: number;
		delta: number;
		schema: ChipSchema | undefined;
		selection: ProjectHistorySelection;
	}
): Pattern[] | null {
	if (!input.schema || !schemaHasChannelEffects(input.schema)) return null;
	const channel = input.pattern.channels[input.channelIndex];
	if (!channel) return null;
	const currentCount = resolveChannelEffectColumnCount(channel);
	const nextCount = currentCount + input.delta;
	if (
		nextCount < MIN_CHANNEL_EFFECT_COLUMNS ||
		nextCount > MAX_CHANNEL_EFFECT_COLUMNS ||
		nextCount === currentCount
	) {
		return null;
	}
	const newPatterns = PatternService.setChannelEffectColumnCount(
		input.patterns,
		input.channelIndex,
		nextCount
	);
	document.record(
		{
			type: 'pattern.edit',
			label: input.delta > 0 ? 'Add effect column' : 'Remove effect column',
			affectedDomains: ['patterns'],
			beforeSelection: input.selection,
			afterSelection: input.selection
		},
		[document.setDiff(['patterns', input.songIndex], input.patterns, newPatterns)]
	);
	document.replaceSongPatterns(input.songIndex, newPatterns);
	return newPatterns;
}

function shiftPatternRowAcrossSongs(
	document: PatternDocument,
	patternId: number,
	rowIndex: number,
	schemaForSong: (songIndex: number) => ChipSchema | undefined,
	selection: ProjectHistorySelection,
	mode: 'insert' | 'remove'
): boolean {
	const beforePatterns = document.songPatterns().map((songPatterns) => [...songPatterns]);
	let changed = false;
	const songs = document.songPatterns();
	for (let songIndex = 0; songIndex < songs.length; songIndex++) {
		const songPatterns = songs[songIndex] ?? [];
		const pattern = songPatterns.find((item) => item.id === patternId);
		if (!pattern) continue;
		const next =
			mode === 'insert'
				? PatternService.insertRowAt(pattern, rowIndex, schemaForSong(songIndex))
				: PatternService.removeRowAt(pattern, rowIndex, schemaForSong(songIndex));
		if (!next) continue;
		changed = true;
		document.replaceSongPatterns(
			songIndex,
			PatternService.updatePatternInArray(songPatterns, next)
		);
	}
	if (!changed) return false;
	document.record(
		{
			type: mode === 'insert' ? 'pattern.insertRow' : 'pattern.removeRow',
			label:
				mode === 'insert'
					? `Insert row in pattern ${patternId}`
					: `Remove row in pattern ${patternId}`,
			affectedDomains: ['patterns'],
			beforeSelection: selection,
			afterSelection: selection
		},
		document.diffPatterns(beforePatterns)
	);
	return true;
}

export function insertPatternRowAcrossSongs(
	document: PatternDocument,
	patternId: number,
	rowIndex: number,
	schemaForSong: (songIndex: number) => ChipSchema | undefined,
	selection: ProjectHistorySelection
): boolean {
	return shiftPatternRowAcrossSongs(
		document,
		patternId,
		rowIndex,
		schemaForSong,
		selection,
		'insert'
	);
}

export function removePatternRowAcrossSongs(
	document: PatternDocument,
	patternId: number,
	rowIndex: number,
	schemaForSong: (songIndex: number) => ChipSchema | undefined,
	selection: ProjectHistorySelection
): boolean {
	return shiftPatternRowAcrossSongs(
		document,
		patternId,
		rowIndex,
		schemaForSong,
		selection,
		'remove'
	);
}

export function commitVirtualChannelLayout(
	document: PatternDocument,
	song: Song,
	songIndex: number,
	patterns: Pattern[],
	result: VirtualChannelLayoutChange,
	selection: ProjectHistorySelection
): void {
	const oldMap = { ...song.virtualChannelMap };
	const oldRoles = cloneVirtualChannelRoles(song.virtualChannelRoles);
	song.virtualChannelMap = result.updatedMap;
	song.virtualChannelRoles = result.updatedRoles;
	document.touchSongs();
	document.replaceSongPatterns(songIndex, result.updatedPatterns);
	document.record(
		{
			type: 'virtualChannels.update',
			label: 'Update virtual channels',
			affectedDomains: ['virtualChannels', 'patterns'],
			beforeSelection: selection,
			afterSelection: selection
		},
		[
			document.setDiff(['songs', songIndex, 'virtualChannelMap'], oldMap, result.updatedMap),
			document.setDiff(
				['songs', songIndex, 'virtualChannelRoles'],
				oldRoles,
				result.updatedRoles
			),
			document.setDiff(['patterns', songIndex], patterns, result.updatedPatterns)
		]
	);
}
