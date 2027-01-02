import type { ChipSchema, ChipSetting, VirtualChannelRoleDefinition } from '../base/schema';
import { SPECTRUM_INTERRUPT_OPTIONS } from '../base/interrupt-options';
import { hexDigitCount } from '../base/field-range';
import {
	OPN_CSM_ROLE,
	OPN_DEFAULT_CLOCK,
	OPN_EXTENDED_CHANNEL,
	OPN_FM_CHANNEL_COUNT,
	OPN_LEVEL_MAX,
	OPN_OPERATOR_ROLES
} from '../../../../public/opn/opn-constants.js';
import {
	FM_A4_SETTING,
	FM_INTERRUPT_SETTING,
	FM_PATTERN_FIELDS,
	FM_PATTERN_TEMPLATE,
	FM_TUNING
} from '../ymfm/schema';
import { OPN_EFFECT_HINTS } from './effects';
import { OPN_DEFAULT_FM_LEVEL, OPN_FM_LEVEL_SETTING } from './song-settings';

export { OPN_DEFAULT_CLOCK };

export const OPN_CLOCK_OPTIONS = [
	{ label: 'TurboSound FM (3.5 MHz)', value: OPN_DEFAULT_CLOCK },
	{ label: 'ZX Spectrum (3.5469 MHz)', value: 3_546_900 },
	{ label: 'PC-88 / PC-98 (3.9936 MHz)', value: 3_993_600 },
	{ label: 'Arcade (3 MHz)', value: 3_000_000 },
	{ label: 'Arcade (4 MHz)', value: 4_000_000 }
];

const OPN_CLOCK_SETTING: ChipSetting = {
	key: 'chipFrequency',
	label: 'Chip Frequency',
	type: 'select',
	options: OPN_CLOCK_OPTIONS,
	defaultValue: OPN_DEFAULT_CLOCK,
	group: 'chip',
	notifyAudioService: true
};

const OPN_LEVEL_SETTING: ChipSetting = {
	key: OPN_FM_LEVEL_SETTING,
	label: 'FM level (%)',
	type: 'number',
	min: 0,
	max: 200,
	defaultValue: OPN_DEFAULT_FM_LEVEL,
	group: 'chip',
	notifyAudioService: true
};

const OPN_VIRTUAL_CHANNEL_ROLES: VirtualChannelRoleDefinition[] = [
	...OPN_OPERATOR_ROLES.map((id, operator) => ({
		id,
		label: `operator ${operator + 1}`,
		headerMark: `Op ${operator + 1}`,
		firstColumnOnly: operator === 0
	})),
	{ id: OPN_CSM_ROLE, label: 'CSM rate', headerMark: 'CSM' }
].map((role) => ({ ...role, channels: [OPN_EXTENDED_CHANNEL] }));

export const OPN_CHIP_SCHEMA: ChipSchema = {
	chipType: 'opn',
	...FM_TUNING,
	...OPN_EFFECT_HINTS.stickyEffects,
	channelLabels: Array.from({ length: OPN_FM_CHANNEL_COUNT }, (_, index) => `FM ${index + 1}`),
	virtualChannelRoles: OPN_VIRTUAL_CHANNEL_ROLES,
	template: FM_PATTERN_TEMPLATE,
	fields: {
		...FM_PATTERN_FIELDS,
		volume: {
			...FM_PATTERN_FIELDS.volume!,
			length: hexDigitCount(OPN_LEVEL_MAX),
			max: OPN_LEVEL_MAX
		}
	},
	settings: [
		OPN_CLOCK_SETTING,
		{ ...FM_INTERRUPT_SETTING, options: SPECTRUM_INTERRUPT_OPTIONS },
		FM_A4_SETTING,
		OPN_LEVEL_SETTING
	]
};
