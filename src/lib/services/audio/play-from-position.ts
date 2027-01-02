import type { Pattern } from '../../models/song';
import type { Table } from '../../models/project';
import type { ChipSchema, ChipField, StickyEffectCommand } from '../../chips/base/schema';
import type { PatternPass } from '../playback/pattern-pass';
import { readLastSpeedCommandOnRow, resolveSpeedCommand } from './playback-speed';

const DETUNE_EFFECT_TYPE = 'D'.charCodeAt(0);
const VOLUME_SLIDE_EFFECT = 8;

export type PlaybackEffectCommand = {
	effect: number;
	delay: number;
	parameter: number;
	tableIndex?: number;
	patternRowFields?: Record<string, number>;
};

export interface GlobalStickyCarry {
	fieldKey: string;
	commands: PlaybackEffectCommand[];
}

export interface PlaybackCarryState {
	parts?: readonly (PlaybackCarryState | null)[];
	channelFields?: Array<Record<string, unknown>>;
	globalFields?: Record<string, unknown>;
	channelStickyEffects?: PlaybackEffectCommand[][];
	globalStickyEffects?: GlobalStickyCarry;
	speed?: number;
	speedTable?: number;
	speedTablePosition?: number;
}

function toNum(v: unknown): number {
	if (v === undefined || v === null) return NaN;
	const n = Number(v);
	return Number.isNaN(n) ? NaN : n;
}

function isGlobalFieldValueSet(key: string, value: unknown, field: ChipField): boolean {
	if (value === undefined || value === null) return false;
	const n = toNum(value);
	if (Number.isNaN(n)) return false;
	const when = field.backtrackWhen ?? 'any';
	if (when === 'nonZero') return n !== 0;
	return true;
}

function isChannelFieldValueSet(key: string, value: unknown, field: ChipField): boolean {
	if (value === undefined || value === null) return false;
	if (field.type === 'note' || key === 'note') {
		const note = value as { name?: number } | undefined;
		const name = note?.name;
		return name !== undefined && name !== null && name !== 0;
	}
	const n = toNum(value);
	if (Number.isNaN(n)) return false;
	if (key === 'table') return n === -1 || n > 0;
	const when = field.backtrackWhen ?? 'any';
	if (when === 'nonZero') return n !== 0;
	return true;
}

type EffectSlot = {
	effect?: unknown;
	delay?: unknown;
	parameter?: unknown;
	tableIndex?: unknown;
};

function readEffectCommand(slot: unknown): PlaybackEffectCommand | null {
	if (!slot || typeof slot !== 'object') return null;
	const effect = slot as EffectSlot;
	const effectType = toNum(effect.effect);
	if (Number.isNaN(effectType) || effectType === 0) return null;
	const parameter = toNum(effect.parameter);
	const delay = toNum(effect.delay);
	const tableIndex = toNum(effect.tableIndex);
	const command: PlaybackEffectCommand = {
		effect: effectType,
		delay: Number.isNaN(delay) ? 0 : delay,
		parameter: Number.isNaN(parameter) ? 0 : parameter & 0xff
	};
	if (!Number.isNaN(tableIndex) && tableIndex >= 0) {
		command.tableIndex = tableIndex;
	}
	return command;
}

function stickyChannelGroup(
	command: StickyEffectCommand,
	schema: ChipSchema,
	channelIndex: number
): string | null {
	if (command.effect === DETUNE_EFFECT_TYPE) return 'detune';
	if (command.effect === VOLUME_SLIDE_EFFECT) return 'volume-slide';
	return schema.stickyChannelEffectGroup?.(command, channelIndex) ?? null;
}

function readStickyGroupsOnRow(
	effects: unknown,
	schema: ChipSchema,
	channelIndex: number
): Map<string, PlaybackEffectCommand> {
	const found = new Map<string, PlaybackEffectCommand>();
	if (!Array.isArray(effects)) return found;
	for (const slot of effects) {
		const command = readEffectCommand(slot);
		if (!command) continue;
		const group = stickyChannelGroup(command, schema, channelIndex);
		if (!group) continue;
		found.delete(group);
		found.set(group, command);
	}
	return found;
}

function isPersistChannelField(key: string, field: ChipField): boolean {
	if (field.usedForBacktracking !== true) return false;
	if (field.type === 'note' || key === 'note') return false;
	return true;
}

export function collectPlaybackCarry(
	patternOrder: number[],
	getPattern: (patternId: number) => Pattern | undefined,
	targetOrderIndex: number,
	targetRow: number,
	schema: ChipSchema,
	tables?: Table[],
	hardwareChannelIndex?: (channelIndex: number) => number,
	earlierPasses?: readonly PatternPass[]
): PlaybackCarryState | null {
	if (targetOrderIndex < 0) return null;
	const targetPatternId = patternOrder[targetOrderIndex];
	const targetPattern = targetPatternId === undefined ? undefined : getPattern(targetPatternId);
	const channelCount = Math.max(
		schema.channelLabels.length,
		targetPattern?.channels?.length ?? 0
	);
	if (channelCount <= 0) return null;

	const channelFieldEntries = schema.fields
		? Object.entries(schema.fields).filter(([key, field]) => isPersistChannelField(key, field))
		: [];
	const globalFieldEntries = schema.globalFields
		? Object.entries(schema.globalFields).filter(
				([_, field]) => field.usedForBacktracking === true
			)
		: [];

	const channelFields = Array.from(
		{ length: channelCount },
		() => ({}) as Record<string, unknown>
	);
	const globalFields: Record<string, unknown> = {};
	const trackGlobalSticky = Boolean(schema.readGlobalStickyRow);
	let speed: number | undefined;
	let speedTable: number | undefined;
	let speedTablePosition: number | undefined;
	const channelStickyFound = Array.from({ length: channelCount }, () => new Set<string>());
	const channelSticky: PlaybackEffectCommand[][] = Array.from({ length: channelCount }, () => []);
	const sharedSticky = new Map<
		string,
		{ channel: number; command: PlaybackEffectCommand; rowKey: string }
	>();
	const globalStickyGroups = new Set<string>();
	const globalSticky: PlaybackEffectCommand[] = [];
	let globalStickyFieldKey: string | undefined;
	let globalStickyClosed = false;

	for (let orderIndex = targetOrderIndex; orderIndex >= 0; orderIndex--) {
		const patternId = patternOrder[orderIndex];
		const pattern = patternId === undefined ? undefined : getPattern(patternId);
		if (!pattern?.channels?.length) continue;
		const isTarget = orderIndex === targetOrderIndex;
		const pass = isTarget ? undefined : earlierPasses?.[orderIndex];
		const rowStart = isTarget ? targetRow - 1 : (pass?.lastRow ?? pattern.length - 1);
		for (let rowIndex = rowStart; rowIndex >= (pass?.firstRow ?? 0); rowIndex--) {
			const patternRow = pattern.patternRows?.[rowIndex] as
				| Record<string, unknown>
				| undefined;
			const channelRows: Array<Record<string, unknown> | undefined> = [];
			for (let ch = 0; ch < pattern.channels.length; ch++) {
				const row = pattern.channels[ch]?.rows?.[rowIndex] as
					| Record<string, unknown>
					| undefined;
				channelRows.push(row && (schema.resolveChannelRow?.(row) ?? row));
			}
			const globalStickyRow =
				trackGlobalSticky && patternRow
					? schema.readGlobalStickyRow!(patternRow, channelRows)
					: undefined;
			if (globalStickyRow?.fieldKey) globalStickyFieldKey = globalStickyRow.fieldKey;
			if (
				globalStickyRow?.group &&
				!globalStickyGroups.has(globalStickyRow.group) &&
				(!globalStickyClosed || globalStickyRow.survivesClose)
			) {
				const command = readEffectCommand(globalStickyRow.effect);
				if (command) {
					if (globalStickyRow.commandFields) {
						command.patternRowFields = globalStickyRow.commandFields;
					}
					globalStickyGroups.add(globalStickyRow.group);
					globalSticky.push(command);
				}
			}
			if (!globalStickyClosed && globalStickyRow?.closesEarlierGroups) {
				globalStickyClosed = true;
			}
			for (const [key, field] of globalFieldEntries) {
				if (key in globalFields) continue;
				if (globalStickyRow?.skipFieldKeys?.includes(key)) continue;
				const value = patternRow?.[key];
				if (!isGlobalFieldValueSet(key, value, field)) continue;
				globalFields[key] = value;
			}
			if (speed === undefined && speedTable === undefined) {
				const command = readLastSpeedCommandOnRow(pattern.channels, rowIndex);
				if (command) {
					const resolved = resolveSpeedCommand(command, tables);
					if (resolved) {
						speed = resolved.speed;
						speedTable = resolved.speedTable;
						speedTablePosition = resolved.speedTablePosition;
					}
				}
			}
			for (let ch = 0; ch < channelCount && ch < pattern.channels.length; ch++) {
				const row = channelRows[ch];
				if (!row) continue;
				const carryForChannel = channelFields[ch];
				for (const [key, field] of channelFieldEntries) {
					if (key in carryForChannel) continue;
					const value = row[key];
					if (!isChannelFieldValueSet(key, value, field)) continue;
					carryForChannel[key] = value;
				}
				const foundGroups = channelStickyFound[ch];
				if (!foundGroups) continue;
				const stickyOnRow = readStickyGroupsOnRow(
					row.effects,
					schema,
					hardwareChannelIndex?.(ch) ?? ch
				);
				const rowKey = `${orderIndex}:${rowIndex}`;
				for (const [group, command] of [...stickyOnRow].reverse()) {
					if (schema.stickyChannelEffectIsShared?.(group)) {
						const existing = sharedSticky.get(group);
						if (!existing || (existing.rowKey === rowKey && ch > existing.channel)) {
							sharedSticky.set(group, { channel: ch, command, rowKey });
						}
						continue;
					}
					if (foundGroups.has(group)) continue;
					foundGroups.add(group);
					channelSticky[ch]?.push(command);
				}
			}
		}
	}
	for (const commands of channelSticky) commands.reverse();
	for (const { channel, command } of sharedSticky.values()) {
		channelSticky[channel]?.push(command);
	}
	globalSticky.reverse();

	const hasChannelFields = channelFields.some((fields) => Object.keys(fields).length > 0);
	const hasGlobalFields = Object.keys(globalFields).length > 0;
	const hasChannelSticky = channelSticky.some((commands) => commands.length > 0);
	const hasGlobalSticky = globalSticky.length > 0 && globalStickyFieldKey !== undefined;
	if (
		!hasChannelFields &&
		!hasGlobalFields &&
		!hasChannelSticky &&
		!hasGlobalSticky &&
		speed === undefined &&
		speedTable === undefined
	) {
		return null;
	}

	const carry: PlaybackCarryState = {};
	if (hasChannelFields) carry.channelFields = channelFields;
	if (hasGlobalFields) carry.globalFields = globalFields;
	if (hasChannelSticky) carry.channelStickyEffects = channelSticky;
	if (hasGlobalSticky && globalStickyFieldKey) {
		carry.globalStickyEffects = { fieldKey: globalStickyFieldKey, commands: globalSticky };
	}
	if (speed !== undefined) carry.speed = speed;
	if (speedTable !== undefined) {
		carry.speedTable = speedTable;
		carry.speedTablePosition = speedTablePosition ?? 0;
	}
	return carry;
}
