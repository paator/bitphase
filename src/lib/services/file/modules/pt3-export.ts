import {
	MAX_PT3_INSTRUMENT_STEPS,
	MAX_PT3_SONGS,
	MAX_PT3_TUNING_TABLE,
	PT3_BANK_ISSUE,
	getPt3CompatibilityIssues,
	isPt3Song
} from '../../../chips/ay/pt3-compatibility';
import { hasPt3Banks, splitPt3Banks } from '../../../chips/ay/pt3-banks';
import {
	MAX_PT3_ORNAMENT_POSITION,
	MAX_PT3_SAMPLE_POSITION
} from '../../../chips/ay/pt3-positions';
import { sharedSpeedAt } from '../../../chips/ay/pt3-turbosound-orders';
import { AY_MIXER_MACRO_FIELDS } from '../../../chips/ay/mixer-macros';
import {
	clampInstrumentMacroLoop,
	macrosToInstrumentRows,
	resolveInstrumentMacros
} from '../../../chips/base/instrument-macros';
import type { Project } from '../../../models/project';
import {
	EffectType,
	NoteName,
	type Effect,
	type Instrument,
	type Pattern
} from '../../../models/song';
import { toSingleByteText } from '../../../utils/single-byte-text';
import { itemsForSong } from '../../../utils/song-bank';
import { HistoryClone } from '../../history/history-clone';
import { downloadFile, sanitizeFilename } from '../../../utils/file-download';
import { instrumentIdToNumber } from '../../../utils/instrument-id';
import { chipCount, totalChipCount, type ChipConfiguration } from '../chip-configuration';

const PT3_MODULE_TAG = [0x50, 0x54, 0x33, 0x21];
const POSITION_LIST = 0xc9;
const SAMPLE_POINTERS = 0x69;
const ORNAMENT_POINTERS = 0xa9;
const TURBOSOUND_MARKER = 0x62;
const NO_TURBOSOUND_PATTERNS = 0x20;
const MAX_MODULE_BYTES = 0x10000;
const MAX_SKIP_BYTE = 0xff;

function integer(value: unknown, min: number, max: number, label: string): number {
	if (typeof value !== 'number' || !Number.isInteger(value) || value < min || value > max) {
		throw new Error(`${label} must be an integer from ${min} to ${max} for PT3 export.`);
	}
	return value;
}

function littleEndian(value: number): [number, number] {
	return [value & 0xff, (value >> 8) & 0xff];
}

function writeText(data: number[], offset: number, value: string, width: number): void {
	const text = toSingleByteText(value).padEnd(width);
	for (let i = 0; i < width; i++) data[offset + i] = text.charCodeAt(i);
}

const SILENT_SAMPLE_STEP: Record<string, unknown> = {
	volume: 0,
	tone: false,
	noise: false,
	envelope: false,
	toneAdd: 0,
	envelopeAdd: 0
};

function encodeSample(instrument: Instrument, reach?: number): number[] {
	const macros = resolveInstrumentMacros(instrument, AY_MIXER_MACRO_FIELDS);
	const rows = macrosToInstrumentRows(macros, AY_MIXER_MACRO_FIELDS);
	integer(rows.length, 1, MAX_PT3_INSTRUMENT_STEPS, `Length of PT3 sample ${instrument.id}`);
	const loop = clampInstrumentMacroLoop(macros.volume.loop, rows.length);
	const data = [loop, rows.length];
	for (const row of padSteps(rows, SILENT_SAMPLE_STEP, reach)) {
		const offset = row.noise ? Number(row.noiseAdd) : Number(row.envelopeAdd);
		const accumulate = row.noise ? row.noiseAccumulation : row.envelopeAccumulation;
		const flags =
			((offset & 31) << 1) |
			(row.envelope ? 0 : 1) |
			(row.amplitudeSliding ? 0x80 : 0) |
			(row.amplitudeSliding && row.amplitudeSlideUp ? 0x40 : 0);
		const mixer =
			Number(row.volume) |
			(row.tone ? 0 : 0x10) |
			(accumulate ? 0x20 : 0) |
			(row.toneAccumulation ? 0x40 : 0) |
			(row.noise ? 0 : 0x80);
		data.push(flags, mixer, ...littleEndian(Number(row.toneAdd)));
	}
	return data;
}

type SpecialCommand = { opcode: number; operands: number[] };

function encodeEffect(effect: Effect, envelope = false): SpecialCommand {
	const { parameter } = effect;
	switch (effect.effect) {
		case EffectType.SlideUp:
		case EffectType.SlideDown:
		case EffectType.EnvelopeSlideUp:
		case EffectType.EnvelopeSlideDown: {
			const step = integer(parameter, 0, 32767, 'Slide step');
			const delay = integer(effect.delay ?? 0, 0, 255, 'Slide delay');
			const isEnvelope =
				envelope ||
				effect.effect === EffectType.EnvelopeSlideUp ||
				effect.effect === EffectType.EnvelopeSlideDown;
			const down =
				effect.effect === EffectType.SlideDown ||
				effect.effect === EffectType.EnvelopeSlideDown;
			return {
				opcode: isEnvelope ? 8 : 1,
				operands: [delay, ...littleEndian(down ? -step : step)]
			};
		}
		case EffectType.Portamento:
			return {
				opcode: 2,
				operands: [
					integer(effect.delay || 1, 1, 255, 'Portamento delay'),
					0,
					0,
					...littleEndian(integer(parameter, 0, 32767, 'Portamento step'))
				]
			};
		case EffectType.SamplePosition:
			return {
				opcode: 3,
				operands: [integer(parameter, 0, MAX_PT3_SAMPLE_POSITION, 'Sample position')]
			};
		case EffectType.OrnamentPosition:
			return {
				opcode: 4,
				operands: [integer(parameter, 0, MAX_PT3_ORNAMENT_POSITION, 'Ornament position')]
			};
		case EffectType.OnOff: {
			const durations = integer(parameter, 0, 255, 'On/off durations');
			return { opcode: 5, operands: [durations >> 4, durations & 15] };
		}
		case EffectType.Speed:
			return { opcode: 9, operands: [integer(parameter, 1, 255, 'Speed')] };
		default:
			throw new Error('Replace unsupported effects before exporting PT3.');
	}
}

interface PatternEvent {
	row: number;
	bytes: number[];
}

function encodeChannel(events: PatternEvent[], length: number): number[] {
	const data: number[] = [];
	let lastSkip = 0;
	for (const [index, event] of events.entries()) {
		const nextRow = events[index + 1]?.row ?? length;
		let skip = nextRow - event.row;
		const needsSecondEvent = skip > MAX_SKIP_BYTE;
		if (needsSecondEvent) skip = MAX_SKIP_BYTE;
		if (skip !== lastSkip) data.push(0xb1, skip);
		data.push(...event.bytes);
		lastSkip = skip;
		if (needsSecondEvent) data.push(0xb1, 1, 0xd0);
	}
	data.push(0);
	return data;
}

function encodePattern(
	pattern: Pattern,
	sampleSlots: ReadonlyMap<number, number>,
	ornamentSlots: ReadonlyMap<number, number>,
	sharedSpeeds?: readonly (number | undefined)[]
): number[][] {
	const length = integer(pattern.length, 1, 256, 'Pattern length');
	const streams: PatternEvent[][] = [[], [], []];
	let previousNoise = -1;
	for (let index = 0; index < length; index++) {
		const global = pattern.patternRows[index];
		const rows = pattern.channels.map((channel) => channel.rows[index]);
		const envelopeEffect = global?.envelopeEffect as Effect | null | undefined;
		const noise = Math.max(0, integer(global?.noiseValue ?? 0, -1, 31, 'Noise period'));

		for (const [channel, row] of rows.entries()) {
			const bytes: number[] = [];
			const sample = integer(row.instrument ?? 0, 0, 1295, 'Instrument slot');
			const ornament = integer(row.table ?? 0, -1, 1295, 'Ornament slot');
			const volume = integer(row.volume ?? 0, 0, 15, 'Channel volume');
			const shape = integer(row.envelopeShape ?? 0, 0, 15, 'Envelope shape');
			if (sample > 0 && row.note.name !== NoteName.None) {
				if (!sampleSlots.has(sample))
					throw new Error(
						`Instrument slot ${sample.toString(36).toUpperCase()} is missing.`
					);
				bytes.push(0xd0 + sampleSlots.get(sample)!);
			}
			if (volume > 0) bytes.push(0xc0 + volume);
			if (shape === 15) {
				bytes.push(0xb0);
			} else if (shape > 0) {
				const period = Math.max(
					0,
					integer(global?.envelopeValue ?? 0, -1, 65535, 'Envelope period')
				);
				bytes.push(0xb1 + shape, period >> 8, period & 0xff);
			}
			if (ornament > 0 && !ornamentSlots.has(ornament)) {
				throw new Error(`Ornament slot ${ornament.toString(16).toUpperCase()} is missing.`);
			}
			if (ornament > 0 || shape > 0) {
				bytes.push(0x40 + (ornamentSlots.get(ornament) ?? 0));
			}
			if (channel === 0 && noise !== previousNoise) bytes.push(0x20 + noise);

			const commands = row.effects
				.filter(
					(effect): effect is Effect =>
						effect !== null && (!sharedSpeeds || effect.effect !== EffectType.Speed)
				)
				.map((effect) => encodeEffect(effect));
			const sharedSpeed = sharedSpeeds?.[index];
			if (channel === 2 && sharedSpeed !== undefined) {
				commands.push({ opcode: 9, operands: [integer(sharedSpeed, 1, 255, 'Speed')] });
			}
			if (channel === 2 && envelopeEffect) commands.push(encodeEffect(envelopeEffect, true));
			for (const command of [...commands].reverse()) bytes.push(command.opcode);

			const { name, octave } = row.note;
			if (index === 0 || bytes.length > 0 || name !== NoteName.None) {
				const end =
					name === NoteName.None
						? 0xd0
						: name === NoteName.Off
							? 0xc0
							: 0x50 +
								(integer(octave, 1, 8, 'Note octave') - 1) * 12 +
								integer(name, NoteName.C, NoteName.B, 'Note') -
								NoteName.C;
				bytes.push(end);
				for (const command of commands) bytes.push(...command.operands);
				streams[channel].push({ row: index, bytes });
			}
		}

		previousNoise = noise;
	}
	return streams.map((events) => encodeChannel(events, length));
}

interface PositionReach {
	samples: Map<number, number>;
	ornaments: Map<number, number>;
}

function measurePositionReach(
	patterns: ReadonlyMap<number, Pattern>,
	order: readonly number[],
	loop: number
): PositionReach {
	const reach: PositionReach = { samples: new Map(), ornaments: new Map() };
	const samples = [0, 0, 0];
	const ornaments = [0, 0, 0];
	const extend = (slots: Map<number, number>, id: number, position: number) =>
		slots.set(id, Math.max(slots.get(id) ?? 0, position + 1));
	for (const patternId of [...order, ...order.slice(loop)]) {
		const pattern = patterns.get(patternId)!;
		for (const [channel, track] of pattern.channels.entries()) {
			for (const row of track.rows) {
				const sample = Number(row.instrument ?? 0);
				const ornament = Number(row.table ?? 0);
				if (sample > 0 && row.note.name !== NoteName.None) samples[channel] = sample;
				if (ornament !== 0) ornaments[channel] = Math.max(0, ornament);
				for (const effect of row.effects) {
					if (effect?.effect === EffectType.SamplePosition) {
						extend(reach.samples, samples[channel], effect.parameter);
					} else if (effect?.effect === EffectType.OrnamentPosition) {
						extend(reach.ornaments, ornaments[channel], effect.parameter);
					}
				}
			}
		}
	}
	return reach;
}

function withPt3Banks(project: Project): Project {
	if (project.songs.length < 2 || hasPt3Banks(project)) return project;
	const draft = HistoryClone.project(project);
	const banks = splitPt3Banks(
		draft,
		draft.songs.map((song) => song.patterns)
	);
	if (!banks) throw new Error(PT3_BANK_ISSUE);
	return Object.assign(draft, banks);
}

function padSteps<T>(steps: readonly T[], filler: T, reach = 0): T[] {
	return [...steps, ...Array<T>(Math.max(0, reach - steps.length)).fill(filler)];
}

export function encodePt3(source: Project): Uint8Array<ArrayBuffer> {
	const project = withPt3Banks(source);
	const issues = getPt3CompatibilityIssues({
		songs: project.songs,
		patterns: project.songs.map((song) => song.patterns),
		patternOrder: project.patternOrder,
		instruments: project.instruments,
		tables: project.tables,
		settings: { title: project.name, author: project.author, tempo: project.tempo }
	});
	if (issues.length > 0) throw new Error(issues.join(' '));
	if (!project.songs.every(isPt3Song)) {
		throw new Error('Turn on PT3 compatibility mode before exporting.');
	}
	if (project.songs.length === 1) return encodePt3Module(project, 0);
	const sharedSpeeds = project.songs.some((song) => song.sequence)
		? undefined
		: collectTurboSoundSpeeds(project);
	const modules = project.songs.map((_, index) => encodePt3Module(project, index, sharedSpeeds));
	const footer = modules.flatMap((module, index) => [
		...PT3_MODULE_TAG,
		...littleEndian(integer(module.length, 1, 65535, `TurboSound module ${index + 1} size`))
	]);
	const tag = [...`0${modules.length}TS`].map((char) => char.charCodeAt(0));
	return Uint8Array.from([...modules.flatMap((module) => [...module]), ...footer, ...tag]);
}

function collectTurboSoundSpeeds(project: Project): Map<number, (number | undefined)[]> {
	const songs = project.songs.map(
		(song) => new Map(song.patterns.map((pattern) => [pattern.id, pattern]))
	);
	const speeds = new Map<number, (number | undefined)[]>();
	for (const id of new Set(project.patternOrder)) {
		const patterns = songs.map((song) => song.get(id)!);
		const { length } = patterns[0];
		if (patterns.some((pattern) => pattern.length !== length)) {
			throw new Error(`Pattern ${id} must have the same length on every TurboSound chip.`);
		}
		speeds.set(
			id,
			Array.from({ length }, (_, row) => sharedSpeedAt(patterns, row))
		);
	}
	return speeds;
}

function encodePt3Module(
	project: Project,
	songIndex: number,
	sharedSpeeds?: ReadonlyMap<number, readonly (number | undefined)[]>
): Uint8Array<ArrayBuffer> {
	const song = project.songs[songIndex];
	const order = song.sequence?.patternOrder ?? project.patternOrder;
	const loopPointId = song.sequence?.loopPointId ?? project.loopPointId;
	const orderLength = integer(order.length, 1, 255, 'Order length');
	const patternIds = [...new Set(order)];
	const indices = new Map(patternIds.map((id, index) => [id, index]));
	const patternTable = POSITION_LIST + orderLength + 1;
	const data: number[] = Array(patternTable + patternIds.length * 6).fill(0);

	writeText(data, 0, 'ProTracker 3.7 compilation of ', 30);
	const isLeader = songIndex === 0;
	writeText(data, 0x1e, isLeader ? project.name : (song.title ?? project.name), 32);
	writeText(data, 0x3e, ' by ', 4);
	writeText(data, 0x42, isLeader ? project.author : (song.author ?? project.author), 32);
	data[TURBOSOUND_MARKER] = NO_TURBOSOUND_PATTERNS;
	data[0x63] = integer(song.tuningTableIndex ?? 2, 0, MAX_PT3_TUNING_TABLE, 'PT3 tuning table');
	data[0x64] = integer(
		song.sequence?.initialSpeed ?? project.initialSpeed,
		1,
		255,
		'Initial speed'
	);
	data[0x65] = orderLength;
	data[0x66] = integer(loopPointId, 0, orderLength - 1, 'Loop position');
	[data[0x67], data[0x68]] = littleEndian(patternTable);
	for (const [index, id] of order.entries()) data[POSITION_LIST + index] = indices.get(id)! * 3;
	data[POSITION_LIST + orderLength] = 0xff;

	function appendBlock(pointer: number, block: number[]): void {
		if (data.length + block.length > MAX_MODULE_BYTES) {
			throw new Error('The encoded PT3 exceeds the 64 KiB address limit.');
		}
		[data[pointer], data[pointer + 1]] = littleEndian(data.length);
		data.push(...block);
	}

	const patterns = new Map(song.patterns.map((pattern) => [pattern.id, pattern]));
	const reach = measurePositionReach(patterns, order, loopPointId);
	const sampleSlots = new Map<number, number>();
	for (const instrument of itemsForSong(project.instruments, songIndex)) {
		const id = instrumentIdToNumber(instrument.id);
		if (instrument.chipType !== 'ay' || id === 0 || sampleSlots.has(id)) {
			throw new Error('Use distinct AY instrument slots for PT3 export.');
		}
		sampleSlots.set(id, id);
		appendBlock(SAMPLE_POINTERS + 2 * id, encodeSample(instrument, reach.samples.get(id)));
	}

	const ornamentSlots = new Map<number, number>();
	appendBlock(ORNAMENT_POINTERS, [0, 1, ...padSteps([0], 0, reach.ornaments.get(0))]);
	for (const table of itemsForSong(project.tables, songIndex)) {
		const id = table.id + 1;
		if (ornamentSlots.has(id)) throw new Error('Use distinct ornament slots for PT3 export.');
		const rows = table.rows.length > 0 ? table.rows : [0];
		ornamentSlots.set(id, id);
		const loop = integer(table.loop, 0, rows.length - 1, 'Ornament loop position');
		appendBlock(ORNAMENT_POINTERS + 2 * id, [
			loop,
			rows.length,
			...padSteps(rows, 0, reach.ornaments.get(id)).map(
				(row) => integer(row, -128, 127, 'Ornament step') & 0xff
			)
		]);
	}

	for (const [index, id] of patternIds.entries()) {
		const channels = encodePattern(
			patterns.get(id)!,
			sampleSlots,
			ornamentSlots,
			sharedSpeeds?.get(id)
		);
		for (const [channel, bytes] of channels.entries()) {
			appendBlock(patternTable + index * 6 + channel * 2, bytes);
		}
	}
	return Uint8Array.from(data);
}

export function canExportPt3(config: ChipConfiguration): boolean {
	const ay = chipCount(config, 'ay');
	return ay >= 1 && ay <= MAX_PT3_SONGS && ay === totalChipCount(config);
}

export async function exportToPt3(
	project: Project,
	onProgress: (progress: number, message: string) => void,
	abortSignal: AbortSignal
): Promise<void> {
	if (abortSignal.aborted) throw new Error('Export cancelled');
	onProgress(10, 'Encoding PT3 module…');
	const bytes = encodePt3(project);
	await downloadFile(
		new Blob([bytes], { type: 'application/octet-stream' }),
		`${sanitizeFilename(project.name || 'project')}.pt3`
	);
	onProgress(100, 'PT3 module exported');
}
