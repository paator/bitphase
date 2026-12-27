import { afterEach, beforeEach, expect, it } from 'vitest';
import { settingsStore } from '@/lib/stores/settings.svelte';
import { viewModeStore } from '@/lib/stores/view-mode.svelte';

const font = () => [settingsStore.patternEditorFontFamily, settingsStore.patternEditorFontSize];

beforeEach(() => {
	localStorage.clear();
	viewModeStore.isPhone = true;
	viewModeStore.showPhoneView();
});

afterEach(() => {
	viewModeStore.isPhone = false;
	localStorage.clear();
	settingsStore.init();
});

it('keeps phone and full editor fonts separate across reloads', () => {
	settingsStore.init();
	expect(font()).toEqual(['Iosevka Charon Mono', 13]);
	settingsStore.set('patternEditorFontSize', 16);
	viewModeStore.showFullEditor();
	expect(font()).toEqual(['JetBrains Mono', 14]);
	settingsStore.set('patternEditorFontSize', 18);
	settingsStore.init();
	expect(font()).toEqual(['JetBrains Mono', 18]);
	viewModeStore.showPhoneView();
	expect(font()).toEqual(['Iosevka Charon Mono', 16]);
});

it('preserves an existing custom pattern font on migration', () => {
	localStorage.setItem('settings', JSON.stringify({ patternEditorFontSize: 17 }));
	settingsStore.init();
	expect(font()).toEqual(['JetBrains Mono', 17]);
});

it('respects a previous choice to keep the default desktop font', () => {
	localStorage.setItem('phoneFontOfferAnswered', 'true');
	settingsStore.init();
	expect(font()).toEqual(['JetBrains Mono', 14]);
});
