/** A touch screen that is too narrow upright, or too short sideways, for the full editor. */
export const PHONE_QUERY =
	'(pointer: coarse) and (max-width: 767px), (pointer: coarse) and (max-height: 499px)';

class ViewModeStore {
	isPhone = $state(false);
	private prefersFullEditor = $state(false);

	constructor() {
		if (typeof window === 'undefined' || !window.matchMedia) return;
		const query = window.matchMedia(PHONE_QUERY);
		this.isPhone = query.matches;
		query.addEventListener('change', () => (this.isPhone = query.matches));
	}

	get showsPhoneView(): boolean {
		return this.isPhone && !this.prefersFullEditor;
	}

	showFullEditor(): void {
		this.prefersFullEditor = true;
	}

	showPhoneView(): void {
		this.prefersFullEditor = false;
	}
}

export const viewModeStore = new ViewModeStore();
