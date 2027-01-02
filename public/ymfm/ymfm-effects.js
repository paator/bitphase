import { overrideYmfmVoiceField } from './ymfm-voice-fields.js';

const CHIP_EFFECT = 'E'.charCodeAt(0);
const FOLLOW_INSTRUMENT = -1;
const NO_TABLE = -1;

/**
 * @typedef {import('./ymfm-voice-fields.js').YmfmVoiceField} YmfmVoiceField
 * @typedef {{ values: string[], max: number }} YmfmEffectTarget
 * @typedef {{
 *   values: string[],
 *   table: string,
 *   position: string,
 *   isShared?: boolean,
 *   select: (parameter: number) => string[],
 *   decode: (parameter: number) => number | null
 * }} YmfmEffectCommand
 */

/** @param {string} id */
const voiceOverrideName = (id) => `${id}Override`;

/**
 * @param {string[]} ids
 * @param {number} max
 * @returns {YmfmEffectTarget}
 */
export const voiceTarget = (ids, max) => ({ values: ids.map(voiceOverrideName), max });

/**
 * @param {string} name
 * @param {string} value
 * @param {number} min
 * @param {number} max
 * @returns {YmfmEffectCommand}
 */
export function valueCommand(name, value, min, max) {
	const values = [value];
	return {
		values,
		table: `${name}Table`,
		position: `${name}TablePosition`,
		select: () => values,
		decode: (parameter) => (parameter >= min && parameter <= max ? parameter : null)
	};
}

/**
 * @param {string} id
 * @param {number} max
 */
export const voiceValueCommand = (id, max) => valueCommand(id, voiceOverrideName(id), 0, max);

/**
 * @param {string} name
 * @param {Record<number, YmfmEffectTarget>} targets
 * @param {YmfmEffectTarget} fallback
 * @param {number} [valueBits]
 * @returns {YmfmEffectCommand}
 */
export function targetCommand(name, targets, fallback, valueBits = 4) {
	const valueMask = (1 << valueBits) - 1;
	return {
		values: [...new Set(Object.values(targets).flatMap((target) => target.values))],
		table: `${name}Table`,
		position: `${name}TablePosition`,
		select: (parameter) => (targets[parameter >> valueBits] ?? fallback).values,
		decode: (parameter) => {
			const value = parameter & valueMask;
			const target = targets[parameter >> valueBits];
			return target && value <= target.max ? value : null;
		}
	};
}

function tableRows(state, tableIndex) {
	return state.getTable(tableIndex)?.rows ?? [];
}

export class YmfmEffects {
	/**
	 * @param {Record<number, YmfmEffectCommand>} commands
	 * @param {YmfmVoiceField[]} voiceFields
	 */
	constructor(commands, voiceFields) {
		this.commands = commands;
		const list = Object.values(commands);
		this.sharedCommands = list.filter((command) => command.isShared);
		this.channelCommands = list.filter((command) => !command.isShared);
		this.voiceOverrides = voiceFields.map((field) => ({
			field,
			value: voiceOverrideName(field.id)
		}));
		/** @type {Array<[string, number]>} */
		this.channelArraySpecs = list.flatMap((command) => [
			...command.values.map(
				(value) => /** @type {[string, number]} */ ([value, FOLLOW_INSTRUMENT])
			),
			/** @type {[string, number]} */ ([command.table, NO_TABLE]),
			/** @type {[string, number]} */ ([command.position, 0])
		]);
	}

	/**
	 * @param {any} state
	 * @param {number} channelIndex
	 * @param {number[]} voice
	 */
	applyVoice(state, channelIndex, voice) {
		for (const { field, value } of this.voiceOverrides) {
			overrideYmfmVoiceField(voice, field, state[value][channelIndex]);
		}
	}

	processRow(state, rowChannel, row) {
		for (const effect of row.effects ?? []) {
			if (effect?.effect !== CHIP_EFFECT) continue;
			const command = this.commands[effect.delay];
			if (!command) continue;
			const channelIndex = command.isShared ? 0 : rowChannel;
			const usesTable = effect.tableIndex >= 0;
			state[command.table][channelIndex] = usesTable ? effect.tableIndex : NO_TABLE;
			state[command.position][channelIndex] = 0;
			const parameter = usesTable
				? (tableRows(state, effect.tableIndex)[0] ?? 0)
				: (effect.parameter ?? 0);
			this._storeValue(state, channelIndex, command, parameter);
		}
	}

	advanceSharedTables(state) {
		this._advanceTables(state, 0, this.sharedCommands);
	}

	advanceChannelTables(state, channelIndex) {
		this._advanceTables(state, channelIndex, this.channelCommands);
	}

	_storeValue(state, channelIndex, command, parameter) {
		const value = command.decode(parameter) ?? FOLLOW_INSTRUMENT;
		for (const name of command.select(parameter)) state[name][channelIndex] = value;
	}

	_advanceTables(state, channelIndex, commands) {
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
			this._storeValue(state, channelIndex, command, rows[position]);
		}
	}
}
