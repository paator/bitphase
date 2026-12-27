export interface Settings {
	volume: number;
	envelopeAsNote: boolean;
	autoEnterInstrument: boolean;
	midiInputDeviceId: string;
	patternEditorFontSize: number;
	patternEditorPageStep: number;
	patternEditorScrollRows: number;
	patternEditorFontFamily: string;
	uiFontFamily: string;
	channelSeparatorWidth: number;
	decimalRowNumbers: boolean;
	hexNumerals: boolean;
	showOscilloscopes: boolean;
	showChannelVolumeBars: boolean;
	showInstrumentPreview: boolean;
	previewFullRow: boolean;
	debugMode: boolean;
	experimentalFeatures: boolean;
	selectionStyle: 'inverted' | 'filled';
	emptyNoteAlignment: 'center' | 'baseline';
	classicInstrumentEditor: boolean;
	pianoRollGhostNotes: boolean;
}

export interface SettingsItem {
	label: string;
	description: string;
	type: string;
	defaultValue: any;
	setting: keyof Settings;
	category?: 'general' | 'keyboard' | 'appearance' | 'ayYm';
	min?: number;
	max?: number;
	step?: number;
	options?: { value: string; label: string }[];
	/** The phone view has no use for it, so it is not offered there. */
	fullEditorOnly?: boolean;
}

export interface SettingsTabState {
	hasUnsavedValue: boolean;
	hasConflictsValue: boolean;
	revert: () => void;
}
