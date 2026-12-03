import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ProjectDiff, ProjectHistoryEntry } from '@/lib/models/history';
import { undoRedoStore } from '@/lib/stores/undo-redo.svelte';

function entry(label: string): ProjectHistoryEntry {
	return {
		type: 'table.add',
		label,
		undoLabel: `Undo ${label}`,
		redoLabel: `Redo ${label}`,
		diffs: [],
		inverseDiffs: [],
		affectedDomains: ['tables']
	};
}

function tablesDiff(before: number, after: number): ProjectDiff {
	return { kind: 'set', path: ['tables'], before, after };
}

describe('coalesced project history', () => {
	beforeEach(() => {
		vi.useFakeTimers();
		vi.setSystemTime(0);
		undoRedoStore.clear();
	});

	afterEach(() => {
		vi.useRealTimers();
		undoRedoStore.clear();
	});

	it('undoes the edit that was just recorded', () => {
		const labels: string[] = [];
		undoRedoStore.setProjectEntryApplier((applied) => labels.push(applied.label));
		undoRedoStore.pushProjectEntry(entry('Previous'));
		undoRedoStore.recordCoalescedProjectEntry(
			'table.update',
			{
				type: 'table.update',
				label: 'Edit table 1',
				affectedDomains: ['tables']
			},
			[tablesDiff(1, 2)]
		);

		undoRedoStore.undo();
		vi.advanceTimersByTime(500);

		expect(labels).toEqual(['Edit table 1']);
		expect(undoRedoStore.canRedo).toBe(true);
		expect(undoRedoStore.nextUndoLabel).toBe('Undo Previous');
	});

	it('keeps the original value when adjacent edits are coalesced', () => {
		let applied: ProjectHistoryEntry | null = null;
		undoRedoStore.setProjectEntryApplier((next) => {
			applied = next;
		});
		const metadata = {
			type: 'instrument.update' as const,
			label: 'Edit instrument 01',
			affectedDomains: ['instruments' as const]
		};
		undoRedoStore.recordCoalescedProjectEntry('instrument.update', metadata, [
			tablesDiff(1, 2)
		]);
		vi.setSystemTime(100);
		undoRedoStore.recordCoalescedProjectEntry(
			'instrument.update',
			{ ...metadata, label: 'Edit instrument 02' },
			[tablesDiff(2, 4)]
		);

		expect(undoRedoStore.getUndoStackSize()).toBe(1);
		undoRedoStore.undo();

		expect(applied?.label).toBe('Edit instrument 02');
		expect(applied?.diffs[0]).toMatchObject({ before: 1, after: 4 });
	});

	it('starts a new entry outside the coalesce window', () => {
		const metadata = {
			type: 'table.update' as const,
			label: 'Edit table 1',
			affectedDomains: ['tables' as const]
		};
		undoRedoStore.recordCoalescedProjectEntry('table.update', metadata, [tablesDiff(1, 2)]);
		vi.setSystemTime(121);
		undoRedoStore.recordCoalescedProjectEntry('table.update', metadata, [tablesDiff(2, 3)]);

		expect(undoRedoStore.getUndoStackSize()).toBe(2);
	});

	it('starts a new entry when the coalesce key changes', () => {
		const metadata = {
			type: 'pattern.edit' as const,
			label: 'Edit pattern 0',
			affectedDomains: ['patterns' as const]
		};
		undoRedoStore.recordCoalescedProjectEntry('pattern.edit:0:0:1:2', metadata, [
			tablesDiff(1, 2)
		]);
		vi.setSystemTime(20);
		undoRedoStore.recordCoalescedProjectEntry('pattern.edit:0:0:2:2', metadata, [
			tablesDiff(2, 3)
		]);

		expect(undoRedoStore.getUndoStackSize()).toBe(2);
	});

	it('keeps the cursor from the first keystroke of a coalesced edit', () => {
		let applied: ProjectHistoryEntry | undefined;
		undoRedoStore.setProjectEntryApplier((entry) => {
			applied = entry;
		});
		const metadata = {
			type: 'pattern.edit' as const,
			label: 'Edit pattern 0',
			affectedDomains: ['patterns' as const],
			beforeSelection: { songIndex: 0, row: 1, column: 2, patternOrderIndex: 3 },
			afterSelection: { songIndex: 0, row: 1, column: 2, patternOrderIndex: 3 }
		};
		undoRedoStore.recordCoalescedProjectEntry('pattern.edit:0:0', metadata, [tablesDiff(1, 2)]);
		vi.setSystemTime(40);
		undoRedoStore.recordCoalescedProjectEntry(
			'pattern.edit:0:0',
			{
				...metadata,
				beforeSelection: { songIndex: 0, row: 4, column: 5, patternOrderIndex: 3 },
				afterSelection: { songIndex: 0, row: 4, column: 5, patternOrderIndex: 3 }
			},
			[tablesDiff(2, 3)]
		);
		undoRedoStore.undo();
		expect(applied?.beforeSelection).toMatchObject({ row: 1, column: 2 });
		expect(applied?.afterSelection).toMatchObject({ row: 4, column: 5 });
	});

	it('removes the entry when a coalesced edit returns to its original value', () => {
		const metadata = {
			type: 'table.update' as const,
			label: 'Edit table 1',
			affectedDomains: ['tables' as const]
		};
		undoRedoStore.recordCoalescedProjectEntry('table.update', metadata, [tablesDiff(1, 2)]);
		vi.setSystemTime(20);
		undoRedoStore.recordCoalescedProjectEntry('table.update', metadata, [tablesDiff(2, 1)]);

		expect(undoRedoStore.getUndoStackSize()).toBe(0);
	});
});
