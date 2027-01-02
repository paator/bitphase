import { collectSettingSideEffects, normalizeChipSettingsRecord } from '../base/chip-settings';
import type { ChipSchema, ChipSetting } from '../base/schema';

export type SettingOverrides = Readonly<Record<string, Partial<ChipSetting>>>;

export function partSchema(
	schema: ChipSchema,
	settingOverrides: SettingOverrides,
	schemaOverrides: Partial<ChipSchema> = {}
): ChipSchema {
	const { fixedSettings = {} } = schemaOverrides;
	const settings = (schema.settings ?? [])
		.filter(({ key }) => !Object.hasOwn(fixedSettings, key))
		.map((setting) => ({ ...setting, ...settingOverrides[setting.key] }));
	const readOnlyKeys = settings.filter(({ readOnly }) => readOnly).map(({ key }) => key);
	return {
		...schema,
		...schemaOverrides,
		settings,
		applySettingSideEffects: (key, value, context) =>
			collectSettingSideEffects(schema, key, value, context).filter(
				(effect) => !readOnlyKeys.includes(effect.key)
			),
		normalizeSettings(record) {
			const kept = Object.fromEntries(readOnlyKeys.map((key) => [key, record[key]]));
			const normalized = normalizeChipSettingsRecord(schema, { ...record, ...fixedSettings });
			return { ...normalized, ...kept };
		}
	};
}
