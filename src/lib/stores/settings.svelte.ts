import type { Settings } from '../components/Settings/types';
import {
	clampIntegerSetting,
	PATTERN_EDITOR_PAGE_STEP_DEFAULT,
	PATTERN_EDITOR_PAGE_STEP_MAX,
	PATTERN_EDITOR_PAGE_STEP_MIN,
	PATTERN_EDITOR_SCROLL_ROWS_DEFAULT,
	PATTERN_EDITOR_SCROLL_ROWS_MAX,
	PATTERN_EDITOR_SCROLL_ROWS_MIN,
	settingsItems
} from '../config/settings';
import { viewModeStore } from './view-mode.svelte';

type PatternFont = Pick<Settings, 'patternEditorFontFamily' | 'patternEditorFontSize'>;
const PHONE_FONT: PatternFont = {
	patternEditorFontFamily: 'Iosevka Charon Mono',
	patternEditorFontSize: 13
};

const STORAGE_KEY = 'settings';

class SettingsStore {
	volume = $state(60);
	envelopeAsNote = $state(false);
	autoEnterInstrument = $state(true);
	midiInputDeviceId = $state('');
	private fullFont = $state<PatternFont>({
		patternEditorFontFamily: 'JetBrains Mono',
		patternEditorFontSize: 14
	});
	private phoneFont = $state<PatternFont>({ ...PHONE_FONT });

	get patternEditorFontSize() {
		return (viewModeStore.showsPhoneView ? this.phoneFont : this.fullFont)
			.patternEditorFontSize;
	}

	get patternEditorFontFamily() {
		return (viewModeStore.showsPhoneView ? this.phoneFont : this.fullFont)
			.patternEditorFontFamily;
	}

	patternEditorPageStep = $state(PATTERN_EDITOR_PAGE_STEP_DEFAULT);
	patternEditorScrollRows = $state(PATTERN_EDITOR_SCROLL_ROWS_DEFAULT);
	uiFontFamily = $state('Fira Code');
	channelSeparatorWidth = $state(1);
	decimalRowNumbers = $state(false);
	hexNumerals = $state(false);
	showOscilloscopes = $state(true);
	showChannelVolumeBars = $state(true);
	showInstrumentPreview = $state(true);
	previewFullRow = $state(true);
	debugMode = $state(false);
	experimentalFeatures = $state(false);
	selectionStyle = $state<'inverted' | 'filled'>('inverted');
	emptyNoteAlignment = $state<'center' | 'baseline'>('center');
	classicInstrumentEditor = $state(false);
	pianoRollGhostNotes = $state(false);

	init(): void {
		const stored = localStorage.getItem(STORAGE_KEY);
		const defaults = Object.fromEntries(
			settingsItems.map((item) => [item.setting, item.defaultValue])
		);
		const saved: Partial<Settings> & { phoneFont?: PatternFont } = stored
			? JSON.parse(stored)
			: {};
		const merged = { ...defaults, ...saved };
		this.fullFont = {
			patternEditorFontFamily:
				saved.patternEditorFontFamily ?? defaults.patternEditorFontFamily,
			patternEditorFontSize: saved.patternEditorFontSize ?? defaults.patternEditorFontSize
		};
		// Older versions saved the defaults even when the user had never chosen a font.
		const custom =
			this.fullFont.patternEditorFontFamily !== defaults.patternEditorFontFamily ||
			this.fullFont.patternEditorFontSize !== defaults.patternEditorFontSize ||
			localStorage.getItem('phoneFontOfferAnswered') !== null;
		this.phoneFont = { ...(saved.phoneFont ?? (custom ? this.fullFont : PHONE_FONT)) };

		for (const { setting } of settingsItems) {
			if (setting === 'patternEditorFontFamily' || setting === 'patternEditorFontSize')
				continue;
			(this as Record<string, unknown>)[setting] = this.normalize(setting, merged[setting]);
		}
		this.save();
	}

	set<K extends keyof Settings>(
		key: K,
		value: Settings[K],
		phoneView = viewModeStore.showsPhoneView
	): void {
		if (key === 'patternEditorFontFamily' || key === 'patternEditorFontSize') {
			const font = phoneView ? this.phoneFont : this.fullFont;
			Object.assign(font, { [key]: value });
		} else {
			(this as Record<string, unknown>)[key] = this.normalize(key, value);
		}
		this.save();
	}

	private normalize(key: keyof Settings, value: unknown): unknown {
		if (key === 'patternEditorPageStep') {
			return clampIntegerSetting(
				value,
				PATTERN_EDITOR_PAGE_STEP_MIN,
				PATTERN_EDITOR_PAGE_STEP_MAX,
				PATTERN_EDITOR_PAGE_STEP_DEFAULT
			);
		}
		if (key === 'patternEditorScrollRows') {
			return clampIntegerSetting(
				value,
				PATTERN_EDITOR_SCROLL_ROWS_MIN,
				PATTERN_EDITOR_SCROLL_ROWS_MAX,
				PATTERN_EDITOR_SCROLL_ROWS_DEFAULT
			);
		}
		return value;
	}

	private save(): void {
		const data: Record<string, unknown> = { ...this.fullFont, phoneFont: this.phoneFont };
		for (const item of settingsItems) {
			if (
				item.setting === 'patternEditorFontFamily' ||
				item.setting === 'patternEditorFontSize'
			)
				continue;
			data[item.setting] = (this as Record<string, unknown>)[item.setting];
		}
		localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
	}
}

export const settingsStore = new SettingsStore();
