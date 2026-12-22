import type { ChipSchema } from '../../chips/base/schema';
import {
	MAX_CHANNEL_EFFECT_COLUMNS,
	MIN_CHANNEL_EFFECT_COLUMNS,
	resolveChannelEffectColumnCount,
	allowsEffectColumnChanges
} from '../../chips/base/channel-effect-columns';
import type {
	ProjectDiff,
	ProjectHistoryEntry,
	ProjectHistoryMetadata,
	ProjectHistoryPath,
	ProjectHistorySelection
} from '../../models/history';
import type { Pattern } from '../../models/song';
import { cloneVirtualChannelRoles, type VirtualChannelRoleMap } from '../../models/virtual-channels';
import { ProjectDiffService } from '../history/project-diff-service';
import { projectStore } from '../../stores/project.svelte';
import { PatternService } from './pattern-service';

export interface VirtualChannelLayoutSnapshot {
	virtualChannelMap: Record<number, number>;
	virtualChannelRoles: VirtualChannelRoleMap;
}

export interface PatternDocument {
	songPatterns(): Pattern[][];
	replaceSongPatterns(songIndex: number, patterns: Pattern[]): void;
	record(metadata: ProjectHistoryMetadata, diffs: ProjectDiff[]): ProjectHistoryEntry | null;
	recordCoalesced(key: string, metadata: ProjectHistoryMetadata, diffs: ProjectDiff[]): boolean | void;
	setDiff(path: ProjectHistoryPath, before: unknown, after: unknown): ProjectDiff;
	virtualChannelLayout(songIndex: number): VirtualChannelLayoutSnapshot;
	applyVirtualChannelLayout(songIndex: number, layout: VirtualChannelLayoutSnapshot): void;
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
		record: (metadata, diffs) => projectStore.recordHistory(metadata, diffs, 'pending'),
		recordCoalesced: (key, metadata, diffs) =>
			projectStore.recordCoalescedHistory(key, metadata, diffs, 'pending'),
		setDiff: (path, before, after) => projectStore.createSetDiff(path, before, after),
		virtualChannelLayout(songIndex) {
			const song = projectStore.songs[songIndex];
			return {
				virtualChannelMap: { ...(song?.virtualChannelMap ?? {}) },
				virtualChannelRoles: cloneVirtualChannelRoles(song?.virtualChannelRoles)
			};
		},
		applyVirtualChannelLayout(songIndex, layout) {
			const song = projectStore.songs[songIndex];
			if (!song) return;
			song.virtualChannelMap = layout.virtualChannelMap;
			song.virtualChannelRoles = layout.virtualChannelRoles;
			projectStore.touchSongs();
		}
	};
}

function diffPatternSongs(
	document: PatternDocument,
	before: Pattern[][],
	after: Pattern[][]
): ProjectDiff[] {
	const songCount = Math.max(before.length, after.length);
	const diffs: ProjectDiff[] = [];
	for (let songIndex = 0; songIndex < songCount; songIndex++) {
		const left = before[songIndex] ?? [];
		const right = after[songIndex] ?? [];
		if (left.length !== right.length) {
			diffs.push(document.setDiff(['patterns', songIndex], left, right));
			continue;
		}
		for (let patternIndex = 0; patternIndex < left.length; patternIndex++) {
			const previous = left[patternIndex];
			const next = right[patternIndex];
			if (previous === next) continue;
			const candidate: ProjectDiff = {
				kind: 'set',
				path: ['patterns', songIndex, patternIndex],
				before: previous,
				after: next
			};
			if (ProjectDiffService.isNoOp(candidate)) continue;
			diffs.push(document.setDiff(['patterns', songIndex, patternIndex], previous, next));
		}
	}
	return diffs;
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
	bulk = false,
	label?: string
): boolean {
	const metadata: ProjectHistoryMetadata = {
		type: bulk ? 'pattern.bulkEdit' : 'pattern.edit',
		label:
			label ?? (bulk ? `Bulk edit pattern ${before.id}` : `Edit pattern ${before.id}`),
		affectedDomains: ['patterns'],
		beforeSelection: selection,
		afterSelection: selection
	};
	const diffs = [document.setDiff(patternHistoryPath(songIndex, patterns, before), before, after)];
	if (bulk) {
		return document.record(metadata, diffs) !== null;
	}
	return document.recordCoalesced(
		`pattern.edit:${songIndex}:${before.id}:${selection.row ?? -1}:${selection.column ?? -1}`,
		metadata,
		diffs
	) !== false;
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
	if (!entry) return null;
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
	const entry = document.record(
		{
			type: 'pattern.resize',
			label: `Resize pattern ${pattern.id}`,
			affectedDomains: ['patterns'],
			beforeSelection: selection,
			afterSelection: { ...selection, row: Math.min(selection.row ?? 0, resized.length - 1) }
		},
		[document.setDiff(patternHistoryPath(songIndex, patterns, pattern), pattern, resized)]
	);
	if (!entry) return null;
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
	if (!input.schema || !allowsEffectColumnChanges(input.schema)) return null;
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
	const entry = document.record(
		{
			type: 'pattern.edit',
			label: input.delta > 0 ? 'Add effect column' : 'Remove effect column',
			affectedDomains: ['patterns'],
			beforeSelection: input.selection,
			afterSelection: input.selection
		},
		[document.setDiff(['patterns', input.songIndex], input.patterns, newPatterns)]
	);
	if (!entry) return null;
	document.replaceSongPatterns(input.songIndex, newPatterns);
	return newPatterns;
}

function shiftPatternRowAcrossSongs(
	document: PatternDocument,
	patternId: number,
	rowIndex: number,
	schemaForSong: (songIndex: number) => ChipSchema | undefined,
	selection: ProjectHistorySelection,
	mode: 'insert' | 'remove',
	keepSongIndex?: number
): boolean {
	const beforePatterns = document.songPatterns().map((songPatterns) => [...songPatterns]);
	const nextPatterns = beforePatterns.map((songPatterns) => [...songPatterns]);
	const changedSongs: number[] = [];
	for (let songIndex = 0; songIndex < beforePatterns.length; songIndex++) {
		if (keepSongIndex !== undefined && songIndex !== keepSongIndex) continue;
		const songPatterns = nextPatterns[songIndex] ?? [];
		const pattern = songPatterns.find((item) => item.id === patternId);
		if (!pattern) continue;
		const next =
			mode === 'insert'
				? PatternService.insertRowAt(pattern, rowIndex, schemaForSong(songIndex))
				: PatternService.removeRowAt(pattern, rowIndex, schemaForSong(songIndex));
		if (!next) continue;
		changedSongs.push(songIndex);
		nextPatterns[songIndex] = PatternService.updatePatternInArray(songPatterns, next);
	}
	if (changedSongs.length === 0) return false;
	const entry = document.record(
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
		diffPatternSongs(document, beforePatterns, nextPatterns)
	);
	if (!entry) return false;
	for (const songIndex of changedSongs) {
		document.replaceSongPatterns(songIndex, nextPatterns[songIndex] ?? []);
	}
	return true;
}

export function insertPatternRowAcrossSongs(
	document: PatternDocument,
	patternId: number,
	rowIndex: number,
	schemaForSong: (songIndex: number) => ChipSchema | undefined,
	selection: ProjectHistorySelection,
	keepSongIndex?: number
): boolean {
	return shiftPatternRowAcrossSongs(
		document,
		patternId,
		rowIndex,
		schemaForSong,
		selection,
		'insert',
		keepSongIndex
	);
}

export function removePatternRowAcrossSongs(
	document: PatternDocument,
	patternId: number,
	rowIndex: number,
	schemaForSong: (songIndex: number) => ChipSchema | undefined,
	selection: ProjectHistorySelection,
	keepSongIndex?: number
): boolean {
	return shiftPatternRowAcrossSongs(
		document,
		patternId,
		rowIndex,
		schemaForSong,
		selection,
		'remove',
		keepSongIndex
	);
}

export function commitVirtualChannelLayout(
	document: PatternDocument,
	songIndex: number,
	patterns: Pattern[],
	result: VirtualChannelLayoutChange,
	selection: ProjectHistorySelection
): void {
	const previous = document.virtualChannelLayout(songIndex);
	const entry = document.record(
		{
			type: 'virtualChannels.update',
			label: 'Update virtual channels',
			affectedDomains: ['virtualChannels', 'patterns'],
			beforeSelection: selection,
			afterSelection: selection
		},
		[
			document.setDiff(
				['songs', songIndex, 'virtualChannelMap'],
				previous.virtualChannelMap,
				result.updatedMap
			),
			document.setDiff(
				['songs', songIndex, 'virtualChannelRoles'],
				previous.virtualChannelRoles,
				result.updatedRoles
			),
			document.setDiff(['patterns', songIndex], patterns, result.updatedPatterns)
		]
	);
	if (!entry) return;
	document.applyVirtualChannelLayout(songIndex, {
		virtualChannelMap: result.updatedMap,
		virtualChannelRoles: result.updatedRoles
	});
	document.replaceSongPatterns(songIndex, result.updatedPatterns);
}
