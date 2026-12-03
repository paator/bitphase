import type { ProjectHistoryEntry } from '../../models/history';
import { pianoRollConflictStore } from '../../stores/piano-roll-conflicts.svelte';
import { undoRedoStore } from '../../stores/undo-redo.svelte';
import {
	commitPatternReplacements,
	projectPatternDocument
} from '../pattern/pattern-edit-session';
import type { PianoConflictNote } from './piano-roll-conflicts';
import type { PatternEdits } from './piano-pattern-session';

export interface PianoEditCursor {
	orderIndex: number;
	row: number;
}

export interface PianoConflictChange {
	before: PianoConflictNote[];
	after: PianoConflictNote[];
}

export function commitPianoPatternEdits(
	songIndex: number,
	edits: PatternEdits,
	cursor: PianoEditCursor
): ProjectHistoryEntry | null {
	if (edits.size === 0) return null;
	const only = edits.size === 1 ? edits.values().next().value : undefined;
	const selection = {
		songIndex,
		row: cursor.row,
		column: 0,
		patternOrderIndex: cursor.orderIndex
	};
	return commitPatternReplacements(projectPatternDocument(), songIndex, edits.values(), {
		type: 'pattern.edit',
		label: only ? `Edit pattern ${only.before.id}` : 'Edit patterns',
		affectedDomains: ['patterns'],
		beforeSelection: selection,
		afterSelection: { ...selection }
	});
}

export function commitPianoConflictEdits(
	songIndex: number,
	edits: PatternEdits,
	conflicts: PianoConflictChange,
	cursor: PianoEditCursor
): void {
	const entry = commitPianoPatternEdits(songIndex, edits, cursor);
	pianoRollConflictStore.replaceAll(conflicts.after);
	const sideEffect = {
		undo: () => pianoRollConflictStore.replaceAll(conflicts.before),
		redo: () => pianoRollConflictStore.replaceAll(conflicts.after)
	};
	if (entry) {
		undoRedoStore.setSideEffect(entry, sideEffect);
		return;
	}
	undoRedoStore.pushEffect('Resolve piano conflicts', sideEffect, {
		songIndex,
		row: cursor.row,
		column: 0,
		patternOrderIndex: cursor.orderIndex
	});
}
