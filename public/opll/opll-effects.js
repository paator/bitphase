import { OPLL_VOICE_FIELDS, overrideOpllVoiceField } from './opll-voice-fields.js';

const CHIP_EFFECT = 'E'.charCodeAt(0);
const FOLLOW_INSTRUMENT = -1;
const NO_TABLE = -1;

/**
 * @typedef {{ values: string[], max: number }} OpllTarget
 * @typedef {{
 *   values: string[],
 *   table: string,
 *   position: string,
 *   isShared?: boolean,
 *   select: (parameter: number) => string[],
 *   decode: (parameter: number) => number | null
 * }} OpllCommand
 */

/**
 * @param {string} name
 * @param {string} value
 * @param {number} min
 * @param {number} max
 * @returns {OpllCommand}
 */
function valueCommand(name, value, min, max) {
	const values = [value];
	return {
		values,
		table: `${name}Table`,
		position: `${name}TablePosition`,
		select: () => values,
		decode: (parameter) => (parameter >= min && parameter <= max ? parameter : null)
	};
}

/** @param {string} id */
const voiceOverrideName = (id) => `${id}Override`;

/**
 * @param {string[]} ids
 * @param {number} max
 * @returns {OpllTarget}
 */
const voiceTarget = (ids, max) => ({ values: ids.map(voiceOverrideName), max });

/**
 * @param {string} name
 * @param {number} max
 */
function operatorTargets(name, max) {
	const ids = [`modulator${name}`, `carrier${name}`];
	const [modulator, carrier] = ids.map((id) => voiceTarget([id], max));
	return { modulator, carrier, both: voiceTarget(ids, max) };
}

/**
 * @param {string} name
 * @param {Record<number, OpllTarget>} targets
 * @param {OpllTarget} fallback
 * @returns {OpllCommand}
 */
function targetCommand(name, targets, fallback) {
	return {
		values: [...new Set(Object.values(targets).flatMap((target) => target.values))],
		table: `${name}Table`,
		position: `${name}TablePosition`,
		select: (parameter) => (targets[parameter >> 4] ?? fallback).values,
		decode: (parameter) => {
			const value = parameter & 15;
			const target = targets[parameter >> 4];
			return target && value <= target.max ? value : null;
		}
	};
}

/**
 * @param {string} name
 * @param {number} max
 */
function operatorCommand(name, max) {
	const { modulator, carrier, both } = operatorTargets(name, max);
	return targetCommand(`operator${name}`, { 0: both, 1: modulator, 2: carrier }, both);
}

function feedbackAndHalfSineCommand() {
	const feedback = voiceTarget(['feedback'], 7);
	const { modulator, carrier, both } = operatorTargets('HalfSine', 1);
	const targets = { 0: feedback, 1: modulator, 2: carrier, 4: both };
	return targetCommand('feedbackAndHalfSine', targets, both);
}

/** @type {Record<number, OpllCommand>} */
const COMMANDS = {
	1: valueCommand('channelPatch', 'channelPatchOverride', 1, 15),
	2: valueCommand('channelSustain', 'channelSustainOverride', 0, 1),
	3: valueCommand('channelLevel', 'channelLevelOverride', 0, 63),
	4: { ...valueCommand('drumSwitch', 'drumSwitch', 0, 1), isShared: true },
	5: feedbackAndHalfSineCommand(),
	6: operatorCommand('Multiplier', 15),
	7: operatorCommand('Attack', 15),
	8: operatorCommand('Decay', 15),
	9: operatorCommand('Sustain', 15),
	10: operatorCommand('Release', 15),
	11: operatorCommand('Hold', 1),
	12: operatorCommand('KeyRate', 1),
	13: operatorCommand('KeyScale', 3),
	14: operatorCommand('Tremolo', 1),
	15: operatorCommand('Vibrato', 1)
};
const COMMAND_LIST = Object.values(COMMANDS);
const VOICE_OVERRIDES = OPLL_VOICE_FIELDS.map((field) => ({
	field,
	value: voiceOverrideName(field.id)
}));
const SHARED_COMMANDS = COMMAND_LIST.filter((command) => command.isShared);
const CHANNEL_COMMANDS = COMMAND_LIST.filter((command) => !command.isShared);

/** @type {Array<[string, number]>} */
export const OPLL_EFFECT_ARRAY_SPECS = COMMAND_LIST.flatMap((command) => [
	...command.values.map((value) => /** @type {[string, number]} */ ([value, FOLLOW_INSTRUMENT])),
	/** @type {[string, number]} */ ([command.table, NO_TABLE]),
	/** @type {[string, number]} */ ([command.position, 0])
]);

function storeValue(state, channelIndex, command, parameter) {
	const value = command.decode(parameter) ?? FOLLOW_INSTRUMENT;
	for (const name of command.select(parameter)) state[name][channelIndex] = value;
}

function tableRows(state, tableIndex) {
	return state.getTable(tableIndex)?.rows ?? [];
}

export function opllDrumsSwitchedOff(state) {
	return state.drumSwitch[0] === 0;
}

/**
 * @param {any} state
 * @param {number} channelIndex
 * @param {number[]} voice
 */
export function applyOpllVoiceEffects(state, channelIndex, voice) {
	for (const { field, value } of VOICE_OVERRIDES) {
		overrideOpllVoiceField(voice, field, state[value][channelIndex]);
	}
}

export function processOpllEffects(state, rowChannel, row) {
	for (const effect of row.effects ?? []) {
		if (effect?.effect !== CHIP_EFFECT) continue;
		const command = COMMANDS[effect.delay];
		if (!command) continue;
		const channelIndex = command.isShared ? 0 : rowChannel;
		const usesTable = effect.tableIndex >= 0;
		state[command.table][channelIndex] = usesTable ? effect.tableIndex : NO_TABLE;
		state[command.position][channelIndex] = 0;
		const parameter = usesTable
			? (tableRows(state, effect.tableIndex)[0] ?? 0)
			: (effect.parameter ?? 0);
		storeValue(state, channelIndex, command, parameter);
	}
}

export function advanceSharedOpllEffectTables(state) {
	advanceTables(state, 0, SHARED_COMMANDS);
}

export function advanceOpllEffectTables(state, channelIndex) {
	advanceTables(state, channelIndex, CHANNEL_COMMANDS);
}

function advanceTables(state, channelIndex, commands) {
	for (const command of commands) {
		const tableIndex = state[command.table][channelIndex];
		if (tableIndex < 0) continue;
		const rows = tableRows(state, tableIndex);
		if (rows.length === 0) continue;
		let position = state[command.position][channelIndex] + 1;
		if (position >= rows.length) {
			const loop = state.getTable(tableIndex).loop;
			position = loop > 0 && loop < rows.length ? loop : 0;
		}
		state[command.position][channelIndex] = position;
		storeValue(state, channelIndex, command, rows[position]);
	}
}
