import type { ChipSchema, ChipField } from '../chips/base/schema';
import {
	getDefaultForFieldType,
	partIndexForChannel,
	partIndexForGlobals,
	partSettingsScope
} from '../chips/base/schema';
import { DEFAULT_CHIP_TYPE } from '../chips/chip-registration';
import { schemaForChip } from '../chips/chip-schemas';
import { recomposeChipSchema } from '../chips/composite/schema';
import {
	applySharedEffectColumnCounts,
	getSharedEffectColumnCounts
} from '../chips/base/channel-effect-columns';
import { ChipSetup, SongPart } from './chip-setup';
import { CommandDelayStyle } from './command-delay-style';
import {
	computeEffectiveChannelLabels,
	getHardwareChannelIndex,
	type VirtualChannelRoleMap
} from './virtual-channels';

enum NoteName {
	None = 0,
	Off,
	C,
	CSharp,
	D,
	DSharp,
	E,
	F,
	FSharp,
	G,
	GSharp,
	A,
	ASharp,
	B,
	Release,
	Lowest,
	Highest
}

enum EffectType {
	Arpeggio = 'A'.charCodeAt(0),
	SlideUp = 1,
	SlideDown = 2,
	Portamento = 'P'.charCodeAt(0),
	SamplePosition = 4,
	OrnamentPosition = 5,
	OnOff = 6,
	NoteDelay = 7,
	VolumeSlide = 8,
	EnvelopeSlideUp = 9,
	EnvelopeSlideDown = 10,
	Speed = 'S'.charCodeAt(0),
	SongEnd = 'Q'.charCodeAt(0),
	PatternJump = 'J'.charCodeAt(0),
	Vibrato = 'V'.charCodeAt(0),
	SineVibrato = 'W'.charCodeAt(0),
	ChipSpecific = 'E'.charCodeAt(0),
	Detune = 'D'.charCodeAt(0)
}

class Note {
	name: NoteName;
	octave: number;

	constructor(name: NoteName = NoteName.None, octave: number = 0) {
		this.name = name;
		this.octave = octave;
	}
}

class Instrument {
	id: string;
	songIndex?: number;
	chipType: string;
	name: string = '';
	color?: string;
	macros?: Record<
		string,
		{ values: (boolean | number | string)[]; loop: number; release?: number }
	>;

	constructor(id: string, name: string = '', chipType: string = DEFAULT_CHIP_TYPE) {
		this.id = id;
		this.chipType = chipType;
		this.name = name || `Instrument ${id}`;
	}
}

class InstrumentRow {
	[key: string]: unknown;

	constructor(data: Record<string, unknown> = {}) {
		Object.assign(this, data);
	}
}

class Effect {
	effect: number;
	delay: number;
	parameter: number;
	tableIndex?: number;

	constructor(effect: number, delay: number = 0, parameter: number = 0, tableIndex?: number) {
		this.effect = effect;
		this.delay = delay;
		this.parameter = parameter;
		this.tableIndex = tableIndex;
	}
}

class Row {
	note: Note;
	effects: (Effect | null)[];
	[key: string]: unknown;

	constructor(fields?: Record<string, ChipField>, data: Partial<Row> = {}) {
		this.note = data.note || new Note();
		this.effects = data.effects || [null];

		if (fields) {
			for (const [key, field] of Object.entries(fields)) {
				if (key === 'note' || key === 'effect') continue;
				if (data[key as keyof Row] !== undefined) {
					this[key] = data[key as keyof Row];
				} else {
					this[key] = getDefaultForFieldType(field.type, key, field.allowZeroValue);
				}
			}
		}

		for (const key of Object.keys(data)) {
			if (key !== 'note' && key !== 'effects' && this[key] === undefined) {
				this[key] = data[key as keyof Row];
			}
		}
	}
}

class PatternRow {
	[key: string]: unknown;

	constructor(globalFields?: Record<string, ChipField>, data: Record<string, unknown> = {}) {
		if (globalFields) {
			for (const [key, field] of Object.entries(globalFields)) {
				if (data[key] !== undefined) {
					this[key] = data[key];
				} else {
					this[key] = getDefaultForFieldType(field.type, key, field.allowZeroValue);
				}
			}
		}
		Object.assign(this, data);
	}
}

class Channel {
	rows: Row[];
	label: string;
	effectColumnCount: number;

	constructor(rowCount: number, label: string, fields?: Record<string, ChipField>) {
		this.rows = Array.from({ length: rowCount }, () => new Row(fields));
		this.label = label;
		this.effectColumnCount = 1;
	}
}

export const DEFAULT_PATTERN_LENGTH = 64;

class Pattern {
	id: number;
	length: number;
	channels: Channel[];
	patternRows: PatternRow[];

	constructor(
		id: number,
		length: number = DEFAULT_PATTERN_LENGTH,
		schema?: ChipSchema,
		effectiveChannelLabels?: string[]
	) {
		this.id = id;
		this.length = length;

		const channelLabels =
			effectiveChannelLabels ??
			schema?.channelLabels ??
			schemaForChip(schema?.chipType).channelLabels;
		const fields = schema?.fields;
		const globalFields = schema?.globalFields;

		this.channels = channelLabels.map((label) => new Channel(length, label, fields));
		this.patternRows = Array.from({ length }, () => new PatternRow(globalFields));
	}
}

export interface SongSequence {
	patternOrder: number[];
	loopPointId: number;
	initialSpeed: number;
	patternOrderColors: Record<number, string>;
}

class Song extends ChipSetup {
	public patterns: Pattern[];
	public title?: string;
	public author?: string;
	public sequence?: SongSequence;
	public defaultPatternLength: number;
	public commandDelayStyle: CommandDelayStyle = CommandDelayStyle.VortexTracker;
	public virtualChannelMap: Record<number, number> = {};
	public virtualChannelRoles: VirtualChannelRoleMap = {};
	public parts?: SongPart[];

	constructor(schema?: ChipSchema, settingsScope?: string) {
		super(schema, settingsScope);
		this.defaultPatternLength = DEFAULT_PATTERN_LENGTH;
		this.patterns = [new Pattern(0, this.defaultPatternLength, schema)];
		if (schema?.parts) {
			this.parts = schema.parts.map(
				({ role, schema: partSchema }) =>
					new SongPart(role, partSchema, partSettingsScope(schema.chipType, role))
			);
		}
	}

	get setups(): readonly ChipSetup[] {
		return this.parts ?? [this];
	}

	part(role: string): SongPart | undefined {
		return this.parts?.find((part) => part.role === role);
	}

	setupForChannel(channelIndex: number): ChipSetup {
		const schema = this.getSchema();
		if (!schema || !this.parts) return this;
		const hardwareChannelIndex = getHardwareChannelIndex(
			channelIndex,
			schema.channelLabels,
			this.virtualChannelMap
		);
		return this.parts[partIndexForChannel(schema, hardwareChannelIndex)] ?? this;
	}

	setupForGlobals(): ChipSetup {
		const schema = this.getSchema();
		return (schema && this.parts?.[partIndexForGlobals(schema)]) ?? this;
	}

	shareSetting(key: string, value: unknown): void {
		for (const setup of new Set<ChipSetup>([this, ...this.setups])) {
			setup.setSetting(key, value);
		}
	}

	setInterruptFrequency(frequency: number): void {
		this.shareSetting('interruptFrequency', frequency);
	}

	override getSchema(): ChipSchema | undefined {
		const schema = super.getSchema();
		if (!schema || !this.parts) return schema;
		return recomposeChipSchema(
			schema,
			this.parts.map((part) => part.getSchema()!)
		);
	}

	getEffectiveChannelLabels(): string[] {
		const hwLabels =
			this.getSchema()?.channelLabels ?? schemaForChip(this.chipType).channelLabels;
		return computeEffectiveChannelLabels(hwLabels, this.virtualChannelMap);
	}

	addPattern(): Pattern {
		const newId = this.patterns.length;
		const effectiveLabels = this.getEffectiveChannelLabels();
		const pattern = new Pattern(
			newId,
			this.defaultPatternLength,
			this.getSchema(),
			effectiveLabels
		);
		if (this.patterns.length > 0) {
			applySharedEffectColumnCounts(pattern, getSharedEffectColumnCounts(this.patterns));
		}
		this.patterns.push(pattern);
		return pattern;
	}
}

export function tempoForInterruptFrequency(interruptFrequency: number): number {
	const hz = interruptFrequency > 0 ? interruptFrequency : 50;
	return Math.min(255, Math.max(1, Math.round(hz * 2.5)));
}

export {
	Song,
	Pattern,
	Channel,
	Row,
	Note,
	Effect,
	NoteName,
	EffectType,
	Instrument,
	InstrumentRow
};
