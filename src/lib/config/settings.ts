import type { SettingsItem } from '../components/Settings/types';

export const PATTERN_EDITOR_PAGE_STEP_MIN = 1;
export const PATTERN_EDITOR_PAGE_STEP_MAX = 256;
export const PATTERN_EDITOR_PAGE_STEP_DEFAULT = 16;

export const PATTERN_EDITOR_SCROLL_ROWS_MIN = 1;
export const PATTERN_EDITOR_SCROLL_ROWS_MAX = 64;
export const PATTERN_EDITOR_SCROLL_ROWS_DEFAULT = 1;

export function clampIntegerSetting(
	value: unknown,
	min: number,
	max: number,
	fallback: number
): number {
	const parsed = typeof value === 'number' ? value : Number(value);
	if (!Number.isFinite(parsed)) return fallback;
	return Math.min(max, Math.max(min, Math.round(parsed)));
}

const MONOSPACE_FONTS = [
	{ value: 'monospace', label: 'System Default' },
	{ value: 'Fira Code', label: 'Fira Code' },
	{ value: 'JetBrains Mono', label: 'JetBrains Mono' },
	{ value: 'IBM Plex Mono', label: 'IBM Plex Mono' },
	{ value: 'Source Code Pro', label: 'Source Code Pro' },
	{ value: 'Iosevka Charon Mono', label: 'Iosevka Charon Mono' },
	{ value: 'Press Start 2P', label: 'Press Start 2P' }
] as const;

const SANS_FONTS = [
	{ value: 'sans-serif', label: 'System Default' },
	{ value: 'Inter', label: 'Inter' },
	{ value: 'Roboto', label: 'Roboto' },
	{ value: 'Open Sans', label: 'Open Sans' }
] as const;

export const settingsItems: SettingsItem[] = [
	{
		label: 'Volume',
		description: 'Changes the master volume of the audio output',
		type: 'range',
		defaultValue: 60,
		setting: 'volume',
		category: 'general'
	},
	{
		label: 'Envelope as Note',
		description: 'Enable envelope input as note for AY chips',
		type: 'toggle',
		defaultValue: false,
		setting: 'envelopeAsNote',
		category: 'ayYm'
	},
	{
		label: 'Classic Instrument Editor',
		description: 'Use the old row-table instrument editor. Macros stay underneath.',
		type: 'toggle',
		defaultValue: false,
		setting: 'classicInstrumentEditor',
		category: 'ayYm'
	},
	{
		label: 'Auto-enter Instrument',
		description: 'Automatically insert the current instrument index when entering notes',
		type: 'toggle',
		defaultValue: true,
		setting: 'autoEnterInstrument',
		category: 'general'
	},
	{
		label: 'Page Up/Down rows',
		description: 'How many rows Page Up and Page Down move in the pattern editor',
		type: 'number',
		defaultValue: PATTERN_EDITOR_PAGE_STEP_DEFAULT,
		setting: 'patternEditorPageStep',
		fullEditorOnly: true,
		category: 'general',
		min: PATTERN_EDITOR_PAGE_STEP_MIN,
		max: PATTERN_EDITOR_PAGE_STEP_MAX,
		step: 1
	},
	{
		label: 'Mouse wheel rows',
		description: 'How many rows each mouse-wheel notch moves in the pattern editor',
		type: 'number',
		defaultValue: PATTERN_EDITOR_SCROLL_ROWS_DEFAULT,
		setting: 'patternEditorScrollRows',
		fullEditorOnly: true,
		category: 'general',
		min: PATTERN_EDITOR_SCROLL_ROWS_MIN,
		max: PATTERN_EDITOR_SCROLL_ROWS_MAX,
		step: 1
	},
	{
		label: 'MIDI device',
		description: 'Which MIDI keyboard to use for note input',
		type: 'select',
		defaultValue: '',
		setting: 'midiInputDeviceId',
		category: 'keyboard',
		options: []
	},
	{
		label: 'Show Preview Playground',
		description: 'Display the preview playground in the right panel',
		type: 'toggle',
		defaultValue: true,
		setting: 'showInstrumentPreview',
		fullEditorOnly: true,
		category: 'general'
	},
	{
		label: 'Preview Full Row',
		description:
			'When enabled, pattern input previews every channel on the current row. When disabled, only the edited channel is previewed',
		type: 'toggle',
		defaultValue: true,
		setting: 'previewFullRow',
		category: 'general'
	},
	{
		label: 'Debug Mode',
		description: 'Show playback debug panel and log each playback row in the console',
		type: 'toggle',
		defaultValue: false,
		setting: 'debugMode',
		fullEditorOnly: true,
		category: 'general'
	},
	{
		label: 'Experimental features',
		description: 'Show unfinished features',
		type: 'toggle',
		defaultValue: false,
		setting: 'experimentalFeatures',
		fullEditorOnly: true,
		category: 'general'
	},
	{
		label: 'Pattern Editor Font Size',
		description: 'Adjust the font size in the pattern editor',
		type: 'number',
		defaultValue: 14,
		setting: 'patternEditorFontSize',
		category: 'appearance',
		min: 8,
		max: 30,
		step: 1
	},
	{
		label: 'Pattern Editor Font Family',
		description: 'Choose the font for the pattern editor',
		type: 'select',
		defaultValue: 'JetBrains Mono',
		setting: 'patternEditorFontFamily',
		category: 'appearance',
		options: [...MONOSPACE_FONTS]
	},
	{
		label: 'UI Font Family',
		description: 'Choose the font for the user interface',
		type: 'select',
		defaultValue: 'Fira Code',
		setting: 'uiFontFamily',
		category: 'appearance',
		options: [
			...MONOSPACE_FONTS.map((font) => ({
				value: font.value,
				label: `${font.label} (Monospace)`
			})),
			...SANS_FONTS.map((font) => ({
				value: font.value,
				label: `${font.label} (Sans-serif)`
			}))
		]
	},
	{
		label: 'Channel Separator Width',
		description: 'Adjust the width of channel separators in the pattern editor',
		type: 'range',
		defaultValue: 1,
		setting: 'channelSeparatorWidth',
		category: 'appearance',
		min: 0,
		max: 3,
		step: 0.1
	},
	{
		label: 'Decimal Row Numbers',
		description: 'Display row numbers in decimal instead of hexadecimal',
		type: 'toggle',
		defaultValue: false,
		setting: 'decimalRowNumbers',
		category: 'appearance'
	},
	{
		label: 'Hexadecimal Numbers',
		description: 'Display instrument and table editor values as hexadecimal',
		type: 'toggle',
		defaultValue: false,
		setting: 'hexNumerals',
		category: 'appearance'
	},
	{
		label: 'Show Oscilloscopes',
		description: 'Display per-channel waveform oscilloscopes',
		type: 'toggle',
		defaultValue: true,
		setting: 'showOscilloscopes',
		category: 'appearance'
	},
	{
		label: 'Show Channel Volume Bars',
		description: 'Display live volume meters under pattern editor channel headers',
		type: 'toggle',
		defaultValue: true,
		setting: 'showChannelVolumeBars',
		category: 'appearance'
	},
	{
		label: 'Selection Style',
		description:
			'Inverted uses a negative filter for high visibility; Filled uses a semi-transparent overlay',
		type: 'select',
		defaultValue: 'inverted',
		setting: 'selectionStyle',
		category: 'appearance',
		options: [
			{ value: 'inverted', label: 'Inverted' },
			{ value: 'filled', label: 'Filled' }
		]
	},
	{
		label: 'Piano roll ghost notes',
		description:
			'Show notes from the other channels as faint gray blocks on the piano roll. They are marked with their channel and cannot be edited',
		type: 'toggle',
		defaultValue: false,
		setting: 'pianoRollGhostNotes',
		fullEditorOnly: true,
		category: 'appearance'
	},
	{
		label: 'Empty note alignment',
		description:
			'Vertical position of empty notes (`---`). Down-aligned matches empty fields that use dots',
		type: 'select',
		defaultValue: 'center',
		setting: 'emptyNoteAlignment',
		category: 'appearance',
		options: [
			{ value: 'center', label: 'Centered' },
			{ value: 'baseline', label: 'Down-aligned' }
		]
	}
];

/** Leaves out the settings, or tabs of settings, that the phone view has no use for. */
export function settingsForView<T extends { fullEditorOnly?: boolean }>(
	items: T[],
	phoneView: boolean
): T[] {
	return phoneView ? items.filter((item) => !item.fullEditorOnly) : items;
}

export const generalSettings = settingsItems.filter((item) => item.category === 'general');
export const keyboardSettings = settingsItems.filter((item) => item.category === 'keyboard');
export const appearanceSettings = settingsItems.filter((item) => item.category === 'appearance');
export const ayYmSettings = settingsItems.filter((item) => item.category === 'ayYm');
