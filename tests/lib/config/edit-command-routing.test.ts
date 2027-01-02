import { afterEach, describe, expect, it, vi } from 'vitest';
import { Song } from '@/lib/models/song';
import {
	buildEditMenuItems,
	canRunPatternEditCommand,
	visiblePatternEditTarget
} from '@/lib/config/keybindings';
import { createMenuActionHandler } from '@/lib/services/app/menu-action-handler';
import type { MenuActionContext } from '@/lib/services/app/menu-action-context';
import { editorStateStore } from '@/lib/stores/editor-state.svelte';
import { settingsStore } from '@/lib/stores/settings.svelte';

function disabled(action: string): boolean {
	const item = buildEditMenuItems().find((entry) => entry.action === action);
	if (!item || typeof item.disabled !== 'function') return false;
	return item.disabled();
}

describe('pattern edit command routing', () => {
	afterEach(() => {
		settingsStore.set('experimentalFeatures', false);
		editorStateStore.setEditView('tracker');
	});

	it('keeps tracker commands available in the tracker', () => {
		expect(visiblePatternEditTarget(false, 'piano-roll')).toBe('tracker');
		expect(canRunPatternEditCommand('increment-value', 'tracker')).toBe(true);
		expect(disabled('increment-value')).toBe(false);
	});

	it('disables tracker-only commands while the piano roll is visible', () => {
		settingsStore.set('experimentalFeatures', true);
		editorStateStore.setEditView('piano-roll');

		expect(visiblePatternEditTarget(true, 'piano-roll')).toBe('piano-roll');
		expect(canRunPatternEditCommand('increment-value', 'piano-roll')).toBe(false);
		expect(canRunPatternEditCommand('copy', 'piano-roll')).toBe(true);
		expect(canRunPatternEditCommand('apply-script', 'piano-roll')).toBe(false);
		expect(canRunPatternEditCommand('change-instrument', 'piano-roll')).toBe(false);
		expect(disabled('change-instrument')).toBe(true);
		expect(disabled('increment-value')).toBe(true);
		expect(disabled('copy')).toBe(false);
	});

	it('sends edit commands to the visible editor instead of the pattern editor directly', async () => {
		const patternEditor = { runEditorCommand: vi.fn() };
		const runPatternEditCommand = vi.fn();
		const handle = createMenuActionHandler({
			getPatternEditor: () => patternEditor,
			runPatternEditCommand
		} as unknown as MenuActionContext);

		await handle({ action: 'increment-value' });

		expect(runPatternEditCommand).toHaveBeenCalledWith('increment-value');
		expect(patternEditor.runEditorCommand).not.toHaveBeenCalled();
	});

	it('changes the instrument on the active pattern selection', async () => {
		const patternEditor = { changeSelectionInstrument: vi.fn() };
		const open = vi.fn().mockResolvedValue(4);
		const handle = createMenuActionHandler({
			getPatternEditor: () => patternEditor,
			getCurrentProject: () => ({ songs: [Object.assign(new Song(), { chipType: 'ay' })] }),
			getActiveSongIndex: () => 0,
			playbackStore: { isPlaying: false },
			modals: { changeInstrument: 'change-instrument-modal' },
			open
		} as unknown as MenuActionContext);

		await handle({ action: 'change-instrument' });

		expect(open).toHaveBeenCalledWith(
			'change-instrument-modal',
			expect.objectContaining({ instruments: expect.any(Array) })
		);
		expect(patternEditor.changeSelectionInstrument).toHaveBeenCalledWith(4);
	});
});
