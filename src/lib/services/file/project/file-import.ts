import type { Chip } from '../../../chips/types';
import { findModuleImporter, moduleImportAccept, unknownModuleMessage } from '../module-importers';
import { octaveRangeNoteCount } from '../../../utils/octave-range';
import { filePickerAccept } from '../../../utils/file-picker-accept';
import { parseCommandDelayStyle } from '../../../models/command-delay-style';
import {
	Project,
	Table,
	normalizeInitialSpeed,
	normalizeNotes,
	normalizeTempo
} from '../../../models/project';
import {
	Song,
	Pattern,
	Channel,
	Row,
	Note,
	Effect,
	NoteName,
	Instrument,
	InstrumentRow,
	DEFAULT_PATTERN_LENGTH
} from '../../../models/song';
import type { ChipSetup } from '../../../models/chip-setup';
import { resolveSchemaForSettings, type ChipSchema } from '../../../chips/base/schema';
import { parseInstrumentMacros } from '../../../chips/base/instrument-macros';
import { DEFAULT_CHIP_TYPE } from '../../../chips/chip-registration';
import { schemaForChip } from '../../../chips/chip-schemas';
import { getInstrumentSpec } from '../../../chips/instrument-registry';
import {
	computeEffectiveChannelLabels,
	getTotalVirtualChannelCount,
	normalizeVirtualChannelMap,
	normalizeVirtualChannelRoles,
	selectChannelsWithinVirtualLimit
} from '../../../models/virtual-channels';
import {
	padEffectsArray,
	patternChannelSchema,
	resolveChannelEffectColumnCount,
	syncSharedEffectColumnLayout
} from '../../../chips/base/channel-effect-columns';
import {
	migrateLegacyInstrument,
	type LegacyInstrument
} from '../../../services/instrument/instrument-legacy-migration';
import { parseHexColor } from '../../../utils/hex-color';

const PROJECT_EXTENSION = '.btp';

export const ACTION_OPEN_ANY = 'open-any';

type FileRecord = Record<string, unknown>;

function isFileRecord(value: unknown): value is FileRecord {
	return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function fileRecord(value: unknown): FileRecord {
	if (!isFileRecord(value)) {
		throw new Error('Project file is not an object');
	}
	return value;
}

function recordList(value: unknown): FileRecord[] | undefined {
	if (!Array.isArray(value)) return undefined;
	return value.map((item) => {
		if (!isFileRecord(item)) {
			throw new TypeError('Expected an object in the project file');
		}
		return item;
	});
}

function text(value: unknown, fallback = ''): string {
	return typeof value === 'string' ? value : fallback;
}

function numberValue(value: unknown, fallback: number): number {
	return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function numberRecord(value: unknown): Record<number, number> {
	if (!isFileRecord(value)) return {};
	const result: Record<number, number> = {};
	for (const [key, entry] of Object.entries(value)) {
		const index = Number(key);
		if (Number.isInteger(index) && typeof entry === 'number') {
			result[index] = entry;
		}
	}
	return result;
}

function reconstructProject(data: FileRecord, getChip: (chipType: string) => Chip | null): Project {
	const songRecords = recordList(data.songs);
	if (!songRecords) throw new Error('Project file has no song list');
	const songs = songRecords.map((songData) => reconstructSong(songData, getChip));
	const tables = recordList(data.tables)?.map((tableData) => reconstructTable(tableData)) ?? [];

	const patternOrderColors =
		typeof data.patternOrderColors === 'object' && data.patternOrderColors !== null
			? (Object.fromEntries(
					Object.entries(data.patternOrderColors).map(([k, v]) => [
						parseInt(k, 10),
						typeof v === 'string' ? v : ''
					])
				) as Record<number, string>)
			: {};

	let instruments: Instrument[] = [];
	const instrumentRecords = recordList(data.instruments);
	const legacyInstrumentRecords = recordList(songRecords[0]?.instruments);
	if (instrumentRecords && instrumentRecords.length > 0) {
		instruments = instrumentRecords.map((instData) => reconstructInstrument(instData));
	} else if (legacyInstrumentRecords && legacyInstrumentRecords.length > 0) {
		instruments = legacyInstrumentRecords.map((instData) => reconstructInstrument(instData));
	}
	if (instruments.length === 0) {
		instruments = [new Instrument('01', 'Instrument 01')];
	}

	const legacySong = songRecords[0];
	const patternOrder = Array.isArray(data.patternOrder)
		? data.patternOrder.filter((id): id is number => typeof id === 'number')
		: [0];
	const project = new Project(
		text(data.name),
		text(data.author),
		songs,
		numberValue(data.loopPointId, 0),
		patternOrder,
		tables.length > 0 ? tables : [new Table(0, [], 0, 'Table 1')],
		patternOrderColors,
		instruments,
		normalizeInitialSpeed(data.initialSpeed ?? legacySong?.initialSpeed),
		normalizeTempo(data.tempo ?? legacySong?.tempo),
		normalizeNotes(data.notes)
	);
	return project;
}

function reconstructTable(data: FileRecord): Table {
	const id = numberValue(data.id, 0);
	const rows = Array.isArray(data.rows)
		? data.rows.filter((row): row is number => typeof row === 'number')
		: [];
	const table = new Table(
		id,
		rows,
		numberValue(data.loop, 0),
		text(data.name, `Table ${(id + 1).toString(36).toUpperCase()}`),
		data.additive === true
	);
	if (Number.isInteger(data.songIndex)) table.songIndex = data.songIndex as number;
	return table;
}

function loadChipSetup(setup: ChipSetup, data: FileRecord, schema: ChipSchema | undefined): void {
	if (
		Array.isArray(data.tuningTable) &&
		data.tuningTable.every((entry) => typeof entry === 'number')
	) {
		setup.tuningTable = data.tuningTable;
	}
	if (typeof data.chipType === 'string') {
		setup.chipType = data.chipType;
	}
	schema?.settings
		?.filter((s) => s.group === 'chip' && s.key)
		.forEach((s) => {
			setup.setSetting(s.key, data[s.key] ?? s.defaultValue);
		});
	if (setup.interruptFrequency === undefined) {
		setup.interruptFrequency = 50;
	}
	const isTableFromSmallerOctaveRange =
		schema?.octaveRange !== undefined &&
		setup.tuningTable.length !== octaveRangeNoteCount(schema.octaveRange);
	if (schema?.defaultTuningTable && !Array.isArray(data.tuningTable)) {
		setup.tuningTable = schema.defaultTuningTable;
	} else if (schema?.resolveTuningTable && isTableFromSmallerOctaveRange) {
		setup.tuningTable = schema.resolveTuningTable(setup.settingValues());
	}
	if (schema?.defaultChipVariant !== undefined && setup.chipVariant === undefined) {
		setup.chipVariant = schema.defaultChipVariant;
	}
	if (schema?.normalizeSettings) {
		setup.applySettings(schema.normalizeSettings(setup.settingValues()));
	}
}

function loadSongSetups(song: Song, data: FileRecord, schema: ChipSchema | undefined): void {
	if (!song.parts) {
		loadChipSetup(song, data, schema);
		return;
	}
	song.chipType = schema?.chipType;
	const partRecords = recordList(data.parts) ?? [];
	for (const part of song.parts) {
		const partData = partRecords.find(({ role }) => role === part.role) ?? {};
		const partSchema = part.getSchema()!;
		loadChipSetup(
			part,
			{ ...partData, chipType: partSchema.chipType },
			resolveSchemaForSettings(partSchema, partData)
		);
	}
	song.setInterruptFrequency(numberValue(data.interruptFrequency, 50));
}

function reconstructSong(data: FileRecord, getChip: (chipType: string) => Chip | null): Song {
	const chip = typeof data.chipType === 'string' ? getChip(data.chipType) : null;
	const schema = chip ? resolveSchemaForSettings(chip.schema, data) : undefined;
	const song = new Song(schema);
	if (typeof data.title === 'string') song.title = data.title;
	if (typeof data.author === 'string') song.author = data.author;
	song.commandDelayStyle = parseCommandDelayStyle(data.commandDelayStyle);

	const sequence = data.sequence as FileRecord | undefined;
	if (sequence && Array.isArray(sequence.patternOrder)) {
		const patternOrder = sequence.patternOrder.filter((id): id is number =>
			Number.isInteger(id)
		);
		song.sequence = {
			patternOrder,
			loopPointId: Math.min(
				Math.max(0, numberValue(sequence.loopPointId, 0)),
				Math.max(0, patternOrder.length - 1)
			),
			initialSpeed: normalizeInitialSpeed(sequence.initialSpeed),
			patternOrderColors: Object.fromEntries(
				Object.entries(sequence.patternOrderColors ?? {}).filter(
					([, color]) => typeof color === 'string'
				)
			)
		};
	}

	const rawVirtualChannelMap = numberRecord(data.virtualChannelMap);
	const hwLabels =
		schema?.channelLabels ??
		schemaForChip(typeof data.chipType === 'string' ? data.chipType : undefined).channelLabels;
	const roles = schema?.virtualChannelRoles;
	const virtualChannelMap = normalizeVirtualChannelMap(
		rawVirtualChannelMap,
		hwLabels.length,
		roles
	);
	song.virtualChannelMap = virtualChannelMap;
	song.virtualChannelRoles = normalizeVirtualChannelRoles(
		data.virtualChannelRoles,
		virtualChannelMap,
		hwLabels.length,
		roles
	);

	const effectiveLabels = computeEffectiveChannelLabels(hwLabels, virtualChannelMap);
	const storedChannelCount = getTotalVirtualChannelCount(hwLabels.length, rawVirtualChannelMap);

	const patternRecords = recordList(data.patterns);
	song.patterns = patternRecords?.map((patternData) => {
		const pattern = reconstructPattern(
			patternData,
			schema,
			effectiveLabels,
			rawVirtualChannelMap
		);
		if (
			patternData.channels &&
			pattern.channels.length === storedChannelCount &&
			storedChannelCount > effectiveLabels.length
		) {
			pattern.channels = selectChannelsWithinVirtualLimit(
				pattern.channels,
				hwLabels.length,
				rawVirtualChannelMap,
				roles
			);
			for (let index = 0; index < pattern.channels.length; index++) {
				pattern.channels[index].label =
					effectiveLabels[index] ?? pattern.channels[index].label;
			}
		}
		return pattern;
	}) || [new Pattern(0, DEFAULT_PATTERN_LENGTH, schema)];
	syncSharedEffectColumnLayout(song.patterns);
	loadSongSetups(song, data, schema);
	const loadedDefaultPatternLength = data.defaultPatternLength;
	song.defaultPatternLength =
		typeof loadedDefaultPatternLength === 'number' &&
		loadedDefaultPatternLength >= 1 &&
		loadedDefaultPatternLength <= 256
			? Math.floor(loadedDefaultPatternLength)
			: DEFAULT_PATTERN_LENGTH;
	return song;
}

function reconstructPattern(
	data: FileRecord,
	schema?: ChipSchema,
	effectiveChannelLabels?: string[],
	virtualChannelMap?: Record<number, number>
): Pattern {
	const length = numberValue(data.length, DEFAULT_PATTERN_LENGTH);
	const pattern = new Pattern(numberValue(data.id, 0), length, schema, effectiveChannelLabels);
	const channelLabels =
		effectiveChannelLabels ??
		schema?.channelLabels ??
		schemaForChip(schema?.chipType).channelLabels;
	const channelRecords = recordList(data.channels);
	if (channelRecords) {
		pattern.channels = channelRecords.map((channelData, index) =>
			reconstructChannel(
				channelData,
				channelLabels[index] ?? String.fromCharCode(65 + index),
				schema && patternChannelSchema(schema, index, virtualChannelMap)
			)
		);
	}
	const patternRowRecords = recordList(data.patternRows);
	if (patternRowRecords && patternRowRecords.length > 0) {
		pattern.patternRows = patternRowRecords.map((rowData) =>
			reconstructPatternRow(rowData, schema)
		);
	}
	return pattern;
}

function reconstructChannel(data: FileRecord, label: string, schema?: ChipSchema): Channel {
	const rowRecords = recordList(data.rows);
	const channel = new Channel(rowRecords?.length || 64, label, schema?.fields);
	if (rowRecords) {
		channel.rows = rowRecords.map((rowData) => reconstructRow(rowData, schema));
	}
	channel.effectColumnCount = resolveChannelEffectColumnCount({
		effectColumnCount:
			typeof data.effectColumnCount === 'number' ? data.effectColumnCount : undefined,
		rows: channel.rows
	});
	for (const row of channel.rows) {
		row.effects = padEffectsArray(row.effects, channel.effectColumnCount);
	}
	return channel;
}

function reconstructRow(data: FileRecord, schema?: ChipSchema): Row {
	const row = new Row(schema?.fields, data as Partial<Row>);
	const note = isFileRecord(data.note) ? reconstructNote(data.note) : null;
	row.note = note ?? new Note();
	row.effects = Array.isArray(data.effects)
		? data.effects.map((effectData) => {
				const effect = isFileRecord(effectData) ? reconstructEffect(effectData) : null;
				return effect;
			})
		: [null];
	return row;
}

function reconstructNote(data: FileRecord): Note {
	const name = typeof data.name === 'number' ? data.name : NoteName.None;
	return new Note(name as NoteName, numberValue(data.octave, 0));
}

function reconstructEffect(data: FileRecord): Effect {
	return new Effect(
		numberValue(data.effect, 0),
		numberValue(data.delay, 0),
		numberValue(data.parameter, 0),
		typeof data.tableIndex === 'number' ? data.tableIndex : undefined
	);
}

function reconstructPatternRow(
	data: FileRecord,
	schema?: ChipSchema
): Pattern['patternRows'][number] {
	const result: Record<string, unknown> = {};
	const write = (key: string, value: unknown, migrate?: (loaded: unknown) => unknown) => {
		if (key.toLowerCase().includes('effect') && isFileRecord(value)) {
			result[key] = reconstructEffect(value);
			return;
		}
		result[key] = migrate ? migrate(value) : value;
	};
	if (schema?.globalFields) {
		for (const [key, field] of Object.entries(schema.globalFields)) {
			if (data[key] !== undefined) {
				write(key, data[key], field.migrateLoadedValue);
			}
		}
	}
	for (const key of Object.keys(data)) {
		if (result[key] === undefined) {
			write(key, data[key]);
		}
	}
	return result as Pattern['patternRows'][number];
}

function reconstructInstrument(data: FileRecord): Instrument {
	let id: string;
	if (typeof data.id === 'string') {
		id = data.id;
	} else {
		const numId = typeof data.id === 'number' ? data.id : 1;
		id = numId.toString(36).toUpperCase().padStart(2, '0');
	}
	const chipType = typeof data.chipType === 'string' ? data.chipType : DEFAULT_CHIP_TYPE;
	const spec = getInstrumentSpec(chipType);
	const instrument = new Instrument(id, text(data.name), chipType);
	if (typeof data.color === 'string') {
		const color = parseHexColor(data.color);
		if (color) instrument.color = color;
	}
	if (Number.isInteger(data.songIndex)) instrument.songIndex = data.songIndex as number;
	const legacy: LegacyInstrument = { ...instrument, ...spec.readPayload(data) };
	if (Array.isArray(data.rows)) {
		legacy.rows = data.rows.map(
			(rowData) =>
				new InstrumentRow(spec.normalizeLegacyRow(isFileRecord(rowData) ? rowData : {}))
		);
	}
	if (typeof data.loop === 'number') {
		legacy.loop = data.loop;
	}
	const macros = parseInstrumentMacros(data.macros);
	if (macros) {
		legacy.macros = macros;
	}
	return migrateLegacyInstrument(legacy);
}

export class FileImportService {
	static reconstructFromJson(json: string, getChip?: (chipType: string) => Chip | null): Project {
		const parsed: unknown = JSON.parse(json);
		const data = fileRecord(parsed);
		const resolveChip =
			getChip ??
			((type: string) => {
				throw new Error(
					'getChip is required when using FileImportService outside browser context. Use reconstructFromJsonWithChip or pass getChip.'
				);
			});
		return reconstructProject(data, resolveChip);
	}

	static async reconstructFromJsonAsync(json: string): Promise<Project> {
		const { getChipByType } = await import('../../../chips/registry');
		return this.reconstructFromJson(json, getChipByType);
	}

	static async decompressData(blob: Blob): Promise<string> {
		const stream = blob.stream();
		const decompressedStream = stream.pipeThrough(new DecompressionStream('gzip'));
		const chunks: Uint8Array[] = [];
		const reader = decompressedStream.getReader();
		while (true) {
			const { done, value } = await reader.read();
			if (done) break;
			chunks.push(value);
		}
		const totalLength = chunks.reduce((acc, chunk) => acc + chunk.length, 0);
		const combined = new Uint8Array(totalLength);
		let offset = 0;
		for (const chunk of chunks) {
			combined.set(chunk, offset);
			offset += chunk.length;
		}
		const decoder = new TextDecoder();
		return decoder.decode(combined);
	}

	private static pickFile(accept: string): Promise<File | null> {
		return new Promise((resolve) => {
			const input = document.createElement('input');
			input.type = 'file';
			input.accept = filePickerAccept(accept);
			input.style.display = 'none';
			const finish = (file: File | null) => {
				input.remove();
				resolve(file);
			};
			input.onchange = () => finish(input.files?.[0] ?? null);
			input.oncancel = () => finish(null);
			document.body.appendChild(input);
			input.click();
		});
	}

	private static async pickAndLoad(
		accept: string,
		load: (file: File) => Promise<Project>,
		onFilePicked?: () => void
	): Promise<Project | null> {
		const file = await this.pickFile(accept);
		if (!file) return null;
		onFilePicked?.();
		try {
			return await load(file);
		} catch (error) {
			console.error('Error loading file:', error);
			throw error;
		}
	}

	static async loadProjectFile(file: Blob): Promise<Project> {
		return this.reconstructFromJsonAsync(await this.decompressData(file));
	}

	static async loadModuleFile(file: File): Promise<Project> {
		const buffer = await file.arrayBuffer();
		const header = String.fromCharCode(...new Uint8Array(buffer).slice(0, 32));
		const importer = findModuleImporter(buffer, header);
		if (!importer) throw new Error(unknownModuleMessage(file.name, buffer));
		return importer.load(file);
	}

	static async loadAnyFile(file: File): Promise<Project> {
		const [first, second] = new Uint8Array(await file.slice(0, 2).arrayBuffer());
		const isGzip = first === 0x1f && second === 0x8b;
		return isGzip ? this.loadProjectFile(file) : this.loadModuleFile(file);
	}

	static async handleMenuAction(
		action: string,
		onFilePicked?: () => void
	): Promise<Project | null> {
		switch (action) {
			case 'open':
				return this.pickAndLoad(
					PROJECT_EXTENSION,
					(file) => this.loadProjectFile(file),
					onFilePicked
				);
			case 'import-module':
				return this.pickAndLoad(
					moduleImportAccept(),
					(file) => this.loadModuleFile(file),
					onFilePicked
				);
			case ACTION_OPEN_ANY:
				return this.pickAndLoad(
					`${PROJECT_EXTENSION},${moduleImportAccept()}`,
					(file) => this.loadAnyFile(file),
					onFilePicked
				);
			default:
				console.warn('Unknown import action:', action);
				return null;
		}
	}
}

export async function handleFileImport(
	action: string,
	onFilePicked?: () => void
): Promise<Project | null> {
	return FileImportService.handleMenuAction(action, onFilePicked);
}
