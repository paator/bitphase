import type { ChipSchema, ChipSettingsTarget } from '../chips/base/schema';
import { resolveSchemaForSettings } from '../chips/base/schema';

export class ChipSetup implements ChipSettingsTarget {
	public tuningTable: number[] = [];
	public chipType?: string;
	public chipVariant?: string;
	public chipFrequency?: number;
	public interruptFrequency = 50;
	public tuningTableIndex?: number;
	public a4TuningHz?: number;
	#schema?: ChipSchema;
	#settingsScope?: string;

	constructor(schema?: ChipSchema, settingsScope?: string) {
		this.#schema = schema;
		this.#settingsScope = settingsScope;
	}

	get settingsScope(): string | undefined {
		return this.#settingsScope ?? this.chipType;
	}

	setSchema(schema: ChipSchema): void {
		this.#schema = schema;
	}

	getSchema(): ChipSchema | undefined {
		return this.#schema && resolveSchemaForSettings(this.#schema, this.settingValues());
	}

	settingValues(): Record<string, unknown> {
		return this as unknown as Record<string, unknown>;
	}

	getSetting(key: string): unknown {
		return this.settingValues()[key];
	}

	setSetting(key: string, value: unknown): void {
		this.applySettings({ [key]: value });
	}

	changeSetting(key: string, value: unknown): void {
		if (this.getSetting(key) === value) return;
		this.setSetting(key, value);
		const schema = this.getSchema();
		if (schema?.resolveTuningTable && schema.tuningTableSettingKeys?.includes(key)) {
			this.tuningTable = schema.resolveTuningTable(this.settingValues());
		}
	}

	applySettings(values: Readonly<Record<string, unknown>>): void {
		Object.assign(this, values, this.#schema?.fixedSettings);
	}
}

export class SongPart extends ChipSetup {
	constructor(
		readonly role: string,
		schema: ChipSchema,
		settingsScope: string
	) {
		super(schema, settingsScope);
		this.chipType = schema.chipType;
	}
}
