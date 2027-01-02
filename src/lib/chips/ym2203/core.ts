import { AY_CHIP } from '../ay/core';
import { composeChip } from '../composite/chip';
import { OPN_CHIP } from '../opn/core';
import {
	YM2203_FM_ROLE,
	YM2203_SSG_ROLE,
	YM2203_TYPE,
	ym2203ChipSchema,
	ym2203SsgClock
} from './schema';

export const YM2203_CHIP = composeChip(
	{
		type: YM2203_TYPE,
		name: 'YM2203',
		newSong: { label: 'YM2203', examples: 'TurboSound FM, PC-88' },
		linkedSettings: [
			{
				key: 'chipFrequency',
				from: YM2203_FM_ROLE,
				to: YM2203_SSG_ROLE,
				convert: ym2203SsgClock
			},
			{ key: 'a4TuningHz', from: YM2203_FM_ROLE, to: YM2203_SSG_ROLE, mutual: true }
		]
	},
	ym2203ChipSchema(),
	[
		{ ...OPN_CHIP, name: 'YM2203 FM' },
		{ ...AY_CHIP, name: 'YM2203 SSG' }
	]
);

export const CHIP = YM2203_CHIP;
