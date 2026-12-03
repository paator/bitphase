import type { ProjectHistorySelection } from '../models/history';
import { undoRedoStore } from './undo-redo.svelte';

class HistoryCursorStore {
	token = $state(0);
	selection = $state<ProjectHistorySelection | null>(null);

	constructor() {
		undoRedoStore.onFeedback(({ selection }) => {
			if (!selection) return;
			this.selection = selection;
			this.token += 1;
		});
	}
}

export const historyCursorStore = new HistoryCursorStore();
