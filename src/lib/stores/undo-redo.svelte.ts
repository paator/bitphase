import type { Action } from '../models/actions';
import type {
	ProjectDiff,
	ProjectHistoryEntry,
	ProjectHistoryMetadata,
	ProjectHistoryPath,
	ProjectHistorySelection
} from '../models/history';
import { ProjectHistoryEntryFactory } from '../services/history/project-history-entry-factory';

const MAX_HISTORY_SIZE = 500;
const HISTORY_COALESCE_MS = 120;

type HistorySideEffect = {
	undo: () => void;
	redo: () => void;
};

type HistoryStackEntry =
	| { kind: 'project'; entry: ProjectHistoryEntry; sideEffect?: HistorySideEffect }
	| {
			kind: 'effect';
			label: string;
			selection?: ProjectHistorySelection;
			sideEffect: HistorySideEffect;
	  }
	| { kind: 'legacy'; action: Action };

type ApplyProjectHistoryEntry = (entry: ProjectHistoryEntry, direction: 'undo' | 'redo') => void;
type HistoryFeedback = {
	direction: 'undo' | 'redo';
	label: string;
	selection?: ProjectHistorySelection;
};
type HistoryFeedbackListener = (feedback: HistoryFeedback) => void;

class UndoRedoStore {
	private undoStack: HistoryStackEntry[] = $state([]);
	private redoStack: HistoryStackEntry[] = $state([]);
	private applyProjectEntry: ApplyProjectHistoryEntry | null = null;
	private feedbackListeners = new Set<HistoryFeedbackListener>();
	private activeCoalesce: {
		key: string;
		stackEntry: HistoryStackEntry;
		baseDiffs: ProjectDiff[];
		at: number;
	} | null = null;
	isApplying = $state(false);

	get canUndo(): boolean {
		return this.undoStack.length > 0;
	}

	get canRedo(): boolean {
		return this.redoStack.length > 0;
	}

	get nextUndoLabel(): string {
		const entry = this.undoStack[this.undoStack.length - 1];
		if (!entry) return 'Undo';
		if (entry.kind === 'project') return entry.entry.undoLabel;
		if (entry.kind === 'effect') return `Undo ${entry.label}`;
		return 'Undo';
	}

	get nextRedoLabel(): string {
		const entry = this.redoStack[this.redoStack.length - 1];
		if (!entry) return 'Redo';
		if (entry.kind === 'project') return entry.entry.redoLabel;
		if (entry.kind === 'effect') return `Redo ${entry.label}`;
		return 'Redo';
	}

	pushAction(action: Action): void {
		this.push({ kind: 'legacy', action });
	}

	pushProjectEntry(entry: ProjectHistoryEntry, sideEffect?: HistorySideEffect): void {
		this.push({ kind: 'project', entry, sideEffect });
	}

	setSideEffect(entry: ProjectHistoryEntry, sideEffect: HistorySideEffect): void {
		for (let index = this.undoStack.length - 1; index >= 0; index--) {
			const stacked = this.undoStack[index];
			if (stacked?.kind !== 'project') continue;
			if (!sameProjectHistoryEntry(stacked.entry, entry)) continue;
			stacked.sideEffect = sideEffect;
			return;
		}
	}

	pushEffect(
		label: string,
		sideEffect: HistorySideEffect,
		selection?: ProjectHistorySelection
	): void {
		this.push({ kind: 'effect', label, sideEffect, selection });
	}

	recordCoalescedProjectEntry(
		key: string,
		metadata: ProjectHistoryMetadata,
		diffs: ProjectDiff[]
	): void {
		if (this.isApplying) return;
		const now = Date.now();
		const top = this.undoStack[this.undoStack.length - 1];
		const active = this.activeCoalesce;
		if (
			active &&
			active.key === key &&
			top === active.stackEntry &&
			now - active.at <= HISTORY_COALESCE_MS
		) {
			const previousSelection =
				top.kind === 'project' ? top.entry.beforeSelection : undefined;
			const entry = ProjectHistoryEntryFactory.create(
				{
					...metadata,
					beforeSelection: previousSelection ?? metadata.beforeSelection
				},
				mergeCoalescedDiffs(active.baseDiffs, diffs)
			);
			if (!entry) {
				this.undoStack.pop();
				this.redoStack = [];
				this.activeCoalesce = null;
				return;
			}
			if (top.kind === 'project') top.entry = entry;
			active.at = now;
			if (this.redoStack.length > 0) this.redoStack = [];
			return;
		}

		const entry = ProjectHistoryEntryFactory.create(metadata, diffs);
		if (!entry) return;
		const baseDiffs = entry.diffs;
		this.push({ kind: 'project', entry });
		const stored = this.undoStack[this.undoStack.length - 1];
		this.activeCoalesce = stored ? { key, stackEntry: stored, baseDiffs, at: now } : null;
	}

	setProjectEntryApplier(applier: ApplyProjectHistoryEntry): void {
		this.applyProjectEntry = applier;
	}

	onFeedback(listener: HistoryFeedbackListener): () => void {
		this.feedbackListeners.add(listener);
		return () => this.feedbackListeners.delete(listener);
	}

	private push(entry: HistoryStackEntry): void {
		this.undoStack.push(entry);
		this.redoStack = [];

		if (this.undoStack.length > MAX_HISTORY_SIZE) {
			this.undoStack.shift();
		}
	}

	undo(): void {
		const entry = this.undoStack.pop();
		if (!entry) return;

		this.apply(entry, 'undo');
		this.redoStack.push(entry);
	}

	redo(): void {
		const entry = this.redoStack.pop();
		if (!entry) return;

		this.apply(entry, 'redo');
		this.undoStack.push(entry);
	}

	clear(): void {
		this.undoStack = [];
		this.redoStack = [];
		this.activeCoalesce = null;
	}

	getUndoStackSize(): number {
		return this.undoStack.length;
	}

	getRedoStackSize(): number {
		return this.redoStack.length;
	}

	private apply(entry: HistoryStackEntry, direction: 'undo' | 'redo'): void {
		this.isApplying = true;
		try {
			if (entry.kind === 'project') {
				if (!this.applyProjectEntry) {
					throw new Error('Project history applier is not registered');
				}
				this.applyProjectEntry(entry.entry, direction);
				const sideEffect =
					direction === 'undo' ? entry.sideEffect?.undo : entry.sideEffect?.redo;
				sideEffect?.();
				this.emitFeedback({
					direction,
					label: entry.entry.label,
					selection:
						direction === 'undo'
							? entry.entry.beforeSelection
							: entry.entry.afterSelection
				});
				return;
			}
			if (entry.kind === 'effect') {
				const sideEffect =
					direction === 'undo' ? entry.sideEffect.undo : entry.sideEffect.redo;
				sideEffect();
				this.emitFeedback({
					direction,
					label: entry.label,
					selection: entry.selection
				});
				return;
			}
			if (direction === 'undo') entry.action.undo();
			else entry.action.execute();
		} finally {
			this.isApplying = false;
		}
	}

	private emitFeedback(feedback: HistoryFeedback): void {
		for (const listener of this.feedbackListeners) {
			listener(feedback);
		}
	}
}

function sameProjectHistoryEntry(left: ProjectHistoryEntry, right: ProjectHistoryEntry): boolean {
	return (
		left.type === right.type &&
		left.label === right.label &&
		left.undoLabel === right.undoLabel &&
		left.redoLabel === right.redoLabel
	);
}

function samePath(left: ProjectHistoryPath, right: ProjectHistoryPath): boolean {
	return left.length === right.length && left.every((segment, index) => segment === right[index]);
}

function mergeCoalescedDiffs(base: ProjectDiff[], next: ProjectDiff[]): ProjectDiff[] {
	return next.map((diff) => {
		if (diff.kind !== 'set') return diff;
		const previous = base.find((item) => item.kind === 'set' && samePath(item.path, diff.path));
		if (!previous || previous.kind !== 'set') return diff;
		return { ...diff, before: previous.before };
	});
}

export const undoRedoStore = new UndoRedoStore();
