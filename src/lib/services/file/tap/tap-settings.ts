export const TAP_PLAYERS = ['psg', 'aymax', 'tsfm'] as const;

export type TapPlayerId = (typeof TAP_PLAYERS)[number];

export const SPECTRUM_BORDER_COLORS = [
	{ value: 0, label: 'Black' },
	{ value: 1, label: 'Blue' },
	{ value: 2, label: 'Red' },
	{ value: 3, label: 'Magenta' },
	{ value: 4, label: 'Green' },
	{ value: 5, label: 'Cyan' },
	{ value: 6, label: 'Yellow' },
	{ value: 7, label: 'White' }
] as const;

export const ZX_SCREEN_BYTES = 6912;
export const TAP_SCREEN_MESSAGE_LIMIT = 192;

export interface TapScreen {
	name: string;
	bytes: Uint8Array;
}

export interface TapExportSettings {
	player: TapPlayerId;
	border: number;
	noiseBorder: boolean;
	meters: boolean;
	loop: boolean;
	screen: TapScreen | null;
	message: string;
}

export const defaultTapExportSettings: TapExportSettings = {
	player: 'psg',
	border: 0,
	noiseBorder: false,
	meters: true,
	loop: true,
	screen: null,
	message: ''
};

export function screenMessage(settings: TapExportSettings): string {
	if (settings.screen) return '';
	const message = settings.message.replace(/\r\n/g, '\n').replace(/\n+$/, '');
	return message.trim() ? message.slice(0, TAP_SCREEN_MESSAGE_LIMIT) : '';
}

export function borderColor(settings: TapExportSettings): number {
	const color = settings.border & 7;
	return color;
}
