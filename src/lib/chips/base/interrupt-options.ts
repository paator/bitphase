import type { SettingOption } from './schema';

export const TV_INTERRUPT_OPTIONS: SettingOption[] = [
	{ label: 'PAL (50 Hz)', value: 50 },
	{ label: 'NTSC (60 Hz)', value: 60 }
];

export const SPECTRUM_INTERRUPT_OPTIONS: SettingOption[] = [
	{ label: 'Pentagon (48.828 Hz)', value: 48.828 },
	...TV_INTERRUPT_OPTIONS
];
