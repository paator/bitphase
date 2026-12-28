import { beforeEach, describe, expect, it } from 'vitest';
import { MAX_NOTES_LENGTH, Project } from '@/lib/models/project';
import { projectStore } from '@/lib/stores/project.svelte';
import { undoRedoStore } from '@/lib/stores/undo-redo.svelte';

describe('project notes', () => {
	beforeEach(() => projectStore.applyProject(new Project()));

	it('keeps the notes in the project and can undo them', () => {
		projectStore.setNotes('Made for a party.\nPlay it loud.');
		expect(projectStore.getCurrentProject().notes).toBe('Made for a party.\nPlay it loud.');

		undoRedoStore.undo();
		expect(projectStore.getCurrentProject().notes).toBe('');
		undoRedoStore.redo();
		expect(projectStore.getCurrentProject().notes).toBe('Made for a party.\nPlay it loud.');
	});

	it('limits the length of the notes', () => {
		projectStore.setNotes('a'.repeat(MAX_NOTES_LENGTH + 1));
		expect(projectStore.notes).toHaveLength(MAX_NOTES_LENGTH);
	});

	it('replaces the notes when another project opens', () => {
		projectStore.setNotes('First track');
		projectStore.applyProject(new Project());
		expect(projectStore.notes).toBe('');
	});
});
