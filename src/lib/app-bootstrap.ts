import { isTauri } from '@tauri-apps/api/core';
import { settingsStore } from './stores/settings.svelte';
import { keybindingsStore } from './stores/keybindings.svelte';
import { editorStateStore } from './stores/editor-state.svelte';
import { selectionPaletteStore } from './stores/selection-palette.svelte';
import { themeStore } from './stores/theme.svelte';
import { themeService } from './services/theme/theme-service';
import { userScriptsStore } from './stores/user-scripts.svelte';
import { midiService } from './services/midi/midi-service';

export function runAppBootstrap(): void {
	settingsStore.init();
	midiService.setSelectedInputId(settingsStore.midiInputDeviceId || null);
	if (isTauri() && settingsStore.midiInputDeviceId) void midiService.requestAccess();
	keybindingsStore.init();
	editorStateStore.init();
	selectionPaletteStore.init();
	themeStore.init(themeService);
	userScriptsStore.init();
}
