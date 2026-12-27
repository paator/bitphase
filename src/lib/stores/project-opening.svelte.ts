/** Tells the screens that a picked song is still loading. */
class ProjectOpeningStore {
	/** The menu action that is opening a project now. */
	action = $state<string | null>(null);

	start(action: string): void {
		this.action = action;
	}

	finish(): void {
		this.action = null;
	}
}

export const projectOpeningStore = new ProjectOpeningStore();
