import type { OctaveRange } from '../../utils/note-utils';

export type FieldType = 'note' | 'hex' | 'symbol' | 'dec' | 'text';

export type BacktrackWhen = 'any' | 'nonZero';

export interface ChipField {
	key: string;
	label?: string;
	type: FieldType;
	length: number;
	color?: string;
	selectable?: 'atomic' | 'character';
	skip?: boolean;
	defaultValue?: unknown;
	allowZeroValue?: boolean;
	usedForBacktracking?: boolean;
	backtrackWhen?: BacktrackWhen;
	previewOnEdit?: boolean;
	noteEquivalent?: boolean;
	fractionalHex?: boolean;
	storesEffect?: boolean;
	amplitude?: boolean;
	migrateLoadedValue?: (value: unknown) => unknown;
}

export type SettingType = 'text' | 'number' | 'select' | 'toggle';

export interface SettingOption {
	label: string;
	value: string | number | boolean;
}

export interface ChipSettingSideEffect {
	key: string;
	value: unknown;
}

export interface SettingCondition {
	key: string;
	value: unknown;
}

export interface ChipSetting {
	key: string;
	label: string;
	type: SettingType;
	options?: SettingOption[];
	defaultValue?: unknown;
	group?: string;
	notifyAudioService?: boolean;
	min?: number;
	max?: number;
	step?: number;
	computedHint?: (value: unknown, context: Record<string, unknown>) => string;
	resolveDisplayValue?: (value: unknown, context: Record<string, unknown>) => unknown;
	fullWidth?: boolean;
	dependsOn?: string[];
	dynamicOption?: {
		value: number;
		label: (context: Record<string, unknown>) => string;
		showWhen?: SettingCondition;
	};
	showWhen?: SettingCondition;
	disabledWhen?: SettingCondition;
	startNewRow?: boolean;
}

export interface StickyEffectCommand {
	effect: number;
	delay: number;
	parameter?: number;
	tableIndex?: number;
}

export interface GlobalStickyRowRead {
	group: string | null;
	closesEarlierGroups: boolean;
	survivesClose?: boolean;
	skipFieldKeys?: string[];
	commandFields?: Record<string, number>;
	effect?: unknown;
	fieldKey?: string;
}

export interface GlobalAnchor {
	field: string;
	beforeChannel: number;
}

export interface VirtualChannelRoleDefinition {
	id: string;
	label: string;
	headerMark: string;
}

export interface ChipSchema {
	chipType: string;
	template: string;
	channelTemplates?: Record<number, string>;
	fields: Record<string, ChipField>;
	excludedEffectCommands?: readonly string[];
	singleEffectColumn?: boolean;
	virtualChannelRoles?: VirtualChannelRoleDefinition[];
	globalTemplate?: string;
	globalFields?: Record<string, ChipField>;
	globalAnchors?: GlobalAnchor[];
	channelLabels: string[];
	globalColumnLabels?: Record<string, string>;
	settings?: ChipSetting[];
	defaultTuningTable?: number[];
	defaultChipVariant?: string;
	resolveTuningTable?: (song: Record<string, unknown>) => number[];
	tuningTableSettingKeys?: string[];
	/** For chips that play other octaves than 1 to 8 */
	octaveRange?: OctaveRange;
	/** For chips whose settings change the channels. Must return the same object for the same channels. */
	schemaForSettings?: (settings: Record<string, unknown>) => ChipSchema;
	applySettingSideEffects?: (
		key: string,
		value: unknown,
		context: Record<string, unknown>
	) => ChipSettingSideEffect[];
	normalizeSettings?: (record: Record<string, unknown>) => Record<string, unknown>;
	stickyChannelEffectGroup?: (effect: StickyEffectCommand, channelIndex: number) => string | null;
	stickyChannelEffectIsShared?: (group: string) => boolean;
	resolveChannelRow?: (row: Record<string, unknown>) => Record<string, unknown>;
	readGlobalStickyRow?: (
		patternRow: Record<string, unknown>,
		channelRows: Array<Record<string, unknown> | undefined>
	) => GlobalStickyRowRead;
}

export function resolveSchemaForSettings(
	schema: ChipSchema,
	settings: Record<string, unknown> | undefined
): ChipSchema {
	return (settings && schema.schemaForSettings?.(settings)) ?? schema;
}

export interface ChipSettingsTarget {
	getSetting(key: string): unknown;
	setSetting(key: string, value: unknown): void;
	applySettings(values: Readonly<Record<string, unknown>>): void;
	settingValues(): Record<string, unknown>;
}

export function applySchemaDefaults(target: ChipSettingsTarget, schema: ChipSchema): void {
	if (!schema.settings) return;

	for (const setting of schema.settings) {
		if (setting.defaultValue !== undefined && target.getSetting(setting.key) === undefined) {
			target.setSetting(setting.key, setting.defaultValue);
		}
	}

	if (schema.normalizeSettings) {
		target.applySettings(schema.normalizeSettings(target.settingValues()));
	}
}

export function getGlobalColumnLabel(schema: ChipSchema, fieldKey: string): string {
	return schema.globalColumnLabels?.[fieldKey] ?? fieldKey;
}

export function getDefaultForFieldType(
	type: FieldType,
	fieldKey?: string,
	allowZeroValue?: boolean
): unknown {
	switch (type) {
		case 'hex':
		case 'dec':
		case 'symbol':
			return 0;
		case 'note':
			return null;
		case 'text':
			return '';
		default:
			return 0;
	}
}
