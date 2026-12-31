class ProjectOpeningStore {
	action = $state<string | null>(null);

	start(action: string): void {
		this.action = action;
	}

	finish(): void {
		this.action = null;
	}
}

export const projectOpeningStore = new ProjectOpeningStore();
