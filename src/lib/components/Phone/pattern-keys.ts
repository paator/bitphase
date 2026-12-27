import type { EffectStatusHint } from '../../chips/base/effect-status';

export interface PatternKey {
	/** The character that the desktop keyboard would type. */
	key: string;
	label: string;
	name?: string;
}

export interface PatternKeyField {
	type: string;
	isEffect: boolean;
	/** The character of the field under the cursor. */
	charOffset: number;
	/** Whether the effect takes its values from a table, as in `A1T3`. */
	usesTable: boolean;
	/** Whether effects can read a table at all. */
	allowsTables?: boolean;
	/** The highest item number that the field accepts, if it has a limit. */
	slots?: number;
}

const HEX = '0123456789ABCDEF';
const BASE_36 = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ';
const EFFECT_TABLE_MARK = 'T';

const NOTE_OFF_KEY: PatternKey = { key: 'A', label: 'OFF', name: 'Stop' };
const NOTE_RELEASE_KEY: PatternKey = { key: '\\', label: '===', name: 'Release' };

/** The keys beside the piano. PT3 songs have no release notes. */
export function noteCutKeys(pt3Mode: boolean): PatternKey[] {
	return pt3Mode ? [NOTE_OFF_KEY] : [NOTE_OFF_KEY, NOTE_RELEASE_KEY];
}

function characters(text: string): PatternKey[] {
	return [...text].map((key) => ({ key, label: key }));
}

function effectCommands(hints: EffectStatusHint[], excluded: readonly string[]): PatternKey[] {
	const commands = new Map<string, PatternKey>();
	for (const { format, name } of hints) {
		const key = format[0];
		if (excluded.includes(key)) continue;
		const known = commands.get(key);
		if (!known) commands.set(key, { key, label: key, name });
		// One command letter can stand for several effects, such as E1 and E2.
		else if (known.name !== name) known.name = undefined;
	}
	return [...commands.values()];
}

/** The keys that make sense at the cursor. A note field uses the piano instead. */
export function patternKeys(
	{ type, isEffect, charOffset, usesTable, allowsTables = true, slots }: PatternKeyField,
	effects: EffectStatusHint[] = [],
	excludedCommands: readonly string[] = []
): PatternKey[] {
	if (isEffect) {
		if (charOffset === 0) return effectCommands(effects, excludedCommands);
		if (charOffset === 2 && allowsTables) return characters(HEX + EFFECT_TABLE_MARK);
		return characters(charOffset === 3 && usesTable ? BASE_36 : HEX);
	}
	if (type === 'dec') return characters('0123456789');
	if (type === 'hex') return characters(HEX);
	return characters(slots === undefined ? BASE_36 : BASE_36.slice(0, slots + 1));
}
