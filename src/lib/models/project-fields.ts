import { PT3_MODE_SETTING } from '../chips/ay/song-settings';
import type { ChipSetting } from '../chips/base/schema';
import { COMMAND_DELAY_STYLE_SETTING, CommandDelayStyle } from './command-delay-style';

export const PROJECT_FIELDS: ChipSetting[] = [
	{
		key: 'title',
		label: 'Title',
		type: 'text',
		group: 'project'
	},
	{
		key: 'author',
		label: 'Author',
		type: 'text',
		group: 'project'
	},
	{
		key: 'defaultPatternLength',
		label: 'Default Pattern Length',
		type: 'number',
		defaultValue: 64,
		group: 'project',
		min: 1,
		max: 256,
		step: 1,
		startNewRow: true
	},
	{
		key: 'tempo',
		label: 'Tempo',
		type: 'number',
		defaultValue: 0,
		group: 'project',
		min: 0,
		max: 255,
		step: 1,
		notifyAudioService: true
	},
	{
		key: 'initialSpeed',
		label: 'Initial Speed',
		type: 'number',
		defaultValue: 3,
		group: 'project',
		min: 1,
		max: 255,
		step: 1
	}
];

export const COMMAND_DELAY_STYLE_FIELD: ChipSetting = {
	key: COMMAND_DELAY_STYLE_SETTING,
	label: 'Commands delay style',
	type: 'toggle',
	options: [
		{ label: 'Bitphase', value: CommandDelayStyle.Bitphase },
		{ label: 'VortexTracker', value: CommandDelayStyle.VortexTracker }
	],
	group: 'advanced',
	notifyAudioService: true,
	disabledWhen: { key: PT3_MODE_SETTING, value: true }
};
