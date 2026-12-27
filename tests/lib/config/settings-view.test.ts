import { describe, expect, it } from 'vitest';
import { settingsForView, settingsItems } from '@/lib/config/settings';

describe('settingsForView', () => {
	it('offers every setting in the full editor', () => {
		expect(settingsForView(settingsItems, false)).toEqual(settingsItems);
	});

	it('leaves out what the phone view does not use', () => {
		const offered = new Set(settingsForView(settingsItems, true).map(({ setting }) => setting));
		const hidden = settingsItems.map(({ setting }) => setting).filter((s) => !offered.has(s));

		expect(hidden).toEqual([
			'patternEditorPageStep',
			'patternEditorScrollRows',
			'showInstrumentPreview',
			'debugMode',
			'experimentalFeatures',
			'pianoRollGhostNotes'
		]);
	});
});
