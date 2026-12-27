import type { MenuItem } from '../components/Menu/types';
import { getAllChips } from '../chips/registry';
import { buildEditMenuItems } from './keybindings';
import { getDemoMenuItems } from './demo-songs';
import { buildExportMenuItems } from './export-formats';
import { ACTION_OPEN_ANY } from '../services/file/project/file-import';
import type { ChipConfiguration } from '../services/file/chip-configuration';

const demoMenuItems: MenuItem[] = getDemoMenuItems();

export const editMenuItems: MenuItem[] = buildEditMenuItems();

export type NewSongOption = {
	label: string;
	action: string;
	examples: string;
};

export const ACTION_CHECK_FOR_UPDATES = 'check-for-updates';
export const ACTION_TOUCH_CONTROLS = 'touch-controls';
export const ACTION_PHONE_VIEW = 'phone-view';
export const ACTION_FULL_EDITOR = 'full-editor';
export const ACTION_RECOVER_SESSION = 'recover-session';

const NEW_SONG_ACTION_PREFIX = 'new-song-';

export function newSongAction(chipType: string): string {
	return `${NEW_SONG_ACTION_PREFIX}${chipType}`;
}

export function chipTypeFromNewSongAction(action: string): string | null {
	return action.startsWith(NEW_SONG_ACTION_PREFIX)
		? action.slice(NEW_SONG_ACTION_PREFIX.length)
		: null;
}

export const newSongOptions: NewSongOption[] = getAllChips().map((chip) => ({
	...chip.newSong,
	action: newSongAction(chip.type)
}));

export const newSongMenuItems: MenuItem[] = newSongOptions.map((option) => ({
	label: option.label,
	type: 'normal',
	action: option.action
}));

export function buildMenuItems(
	chipConfig: ChipConfiguration,
	experimentalFeatures = false,
	desktop = false,
	hasRecoverableSession = false,
	isPhone = false
): MenuItem[] {
	return [
		{
			label: 'File',
			items: [
				{
					label: 'New',
					type: 'expandable',
					items: [
						{ label: 'Project', type: 'normal', icon: '📁', action: 'new-project' },
						{
							label: 'Song',
							type: 'expandable',
							icon: '📁',
							items: newSongMenuItems
						}
					]
				},
				{ label: 'Open', type: 'normal', action: 'open' },
				{ label: 'Import Module', type: 'normal', action: 'import-module' },
				...(hasRecoverableSession
					? [
							{
								label: 'Recover Previous Session',
								type: 'normal' as const,
								action: ACTION_RECOVER_SESSION
							}
						]
					: []),
				{ label: 'Save', type: 'normal', action: 'save' },
				{
					label: 'Export',
					type: 'expandable',
					items: buildExportMenuItems(chipConfig)
				}
			]
		},
		{
			label: 'Edit',
			items: buildEditMenuItems()
		},
		{
			label: 'View',
			items: [
				...(isPhone
					? [
							{
								label: 'Phone view',
								type: 'normal' as const,
								action: ACTION_PHONE_VIEW
							}
						]
					: []),
				...(experimentalFeatures
					? [
							{
								label: 'Tracker',
								type: 'normal' as const,
								action: 'edit-view-tracker'
							},
							{
								label: 'Piano roll',
								type: 'normal' as const,
								action: 'edit-view-piano-roll'
							}
						]
					: []),
				{
					label: 'Appearance',
					type: 'normal',
					action: 'appearance'
				},
				{
					label: 'Toggle expand panel',
					type: 'normal',
					action: 'toggle-expand-panel'
				}
			]
		},
		{
			label: 'Settings',
			type: 'normal',
			action: 'settings'
		},
		{
			label: 'Help',
			items: [
				{
					label: 'Demo songs',
					type: 'expandable',
					items:
						demoMenuItems.length > 0
							? demoMenuItems
							: [{ label: 'No demo songs', type: 'normal', disabled: true }]
				},
				{ label: 'Documentation', type: 'normal', action: 'documentation' },
				{ label: 'Effects', type: 'normal', action: 'effects' },
				...(desktop
					? [
							{
								label: 'Check for Updates…',
								type: 'normal' as const,
								action: ACTION_CHECK_FOR_UPDATES
							}
						]
					: []),
				{ label: 'About', type: 'normal', action: 'about' }
			]
		}
	];
}

/** What the phone view shows in place of a menu item, or null where it has nothing to offer. */
const PHONE_REPLACEMENTS: Record<string, MenuItem | null> = {
	open: { label: 'Open', type: 'normal', action: ACTION_OPEN_ANY },
	'import-module': null,
	[ACTION_PHONE_VIEW]: { label: 'Full editor', type: 'normal', action: ACTION_FULL_EDITOR },
	'edit-view-tracker': null,
	'edit-view-piano-roll': null,
	'toggle-expand-panel': null
};

/** The menus for the phone view. Its editors have their own buttons for the Edit menu. */
export function toPhoneMenuItems(menus: MenuItem[]): MenuItem[] {
	return menus
		.filter(({ label }) => label !== 'Edit')
		.map((menu) => ({
			...menu,
			items: menu.items?.flatMap((item) => {
				if (item.action === 'documentation') {
					return [
						item,
						{
							label: 'Touch controls',
							type: 'normal' as const,
							action: ACTION_TOUCH_CONTROLS
						}
					];
				}
				const replacement = PHONE_REPLACEMENTS[item.action ?? ''];
				if (replacement === null) return [];
				return [replacement ?? item];
			})
		}));
}
