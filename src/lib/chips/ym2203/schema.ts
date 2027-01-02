import { AY_CHIP_SCHEMA } from '../ay/schema';
import { PT3_MODE_SETTING } from '../ay/song-settings';
import { partSettingsScope } from '../base/schema';
import { partSchema } from '../composite/part-schema';
import { composeChipSchema } from '../composite/schema';
import { OPN_CHIP_SCHEMA, OPN_CLOCK_OPTIONS, OPN_DEFAULT_CLOCK } from '../opn/schema';
import { lazy } from '../../utils/memoize';

const COMPUTED_TUNING_TABLE = 5;

export const YM2203_TYPE = 'ym2203';
export const YM2203_FM_ROLE = 'fm';
export const YM2203_SSG_ROLE = 'ssg';
export const YM2203_FM_SCOPE = partSettingsScope(YM2203_TYPE, YM2203_FM_ROLE);
export const YM2203_SSG_SCOPE = partSettingsScope(YM2203_TYPE, YM2203_SSG_ROLE);
export const YM2203_PRESCALER = { register: 0x2d, ssgDivider: 4 };

export function ym2203SsgClock(masterClock: number): number {
	return (masterClock * 2) / YM2203_PRESCALER.ssgDivider;
}

const ssgClockOptions = () =>
	OPN_CLOCK_OPTIONS.map(({ value }) => {
		const clock = ym2203SsgClock(value);
		return { label: `${clock / 1_000_000} MHz`, value: clock };
	});

const ym2203SsgSchema = () =>
	partSchema(
		AY_CHIP_SCHEMA,
		{
			chipFrequency: {
				options: ssgClockOptions(),
				defaultValue: ym2203SsgClock(OPN_DEFAULT_CLOCK),
				readOnly: true,
				resolveDisplayValue: undefined
			},
			tuningTableIndex: { defaultValue: COMPUTED_TUNING_TABLE },
			[PT3_MODE_SETTING]: { hidden: true }
		},
		{
			defaultChipVariant: 'YM',
			fixedSettings: { chipVariant: 'YM', stMixing: false }
		}
	);

export const ym2203ChipSchema = lazy(() =>
	composeChipSchema(YM2203_TYPE, [
		{ role: YM2203_FM_ROLE, schema: OPN_CHIP_SCHEMA },
		{ role: YM2203_SSG_ROLE, schema: ym2203SsgSchema() }
	])
);
