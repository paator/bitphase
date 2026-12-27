const CHIP_EFFECT = 'E'.charCodeAt(0);
const FOLLOW_INSTRUMENT = -1;
const NO_TABLE = -1;

/**
 * Each command holds its value per channel until the next one, or steps through a table.
 * decode returns null when the instrument decides again.
 *
 * @type {Record<number, { value: string, table: string, position: string, decode: (parameter: number) => number | null }>}
 */
const COMMANDS = {
	1: {
		value: 'channelPatchOverride',
		table: 'channelPatchTable',
		position: 'channelPatchTablePosition',
		decode: (parameter) => (parameter >= 1 && parameter <= 15 ? parameter : null)
	},
	2: {
		value: 'channelSustainOverride',
		table: 'channelSustainTable',
		position: 'channelSustainTablePosition',
		decode: (parameter) => (parameter === 0 || parameter === 1 ? parameter : null)
	},
	3: {
		value: 'channelLevelOverride',
		table: 'channelLevelTable',
		position: 'channelLevelTablePosition',
		decode: (parameter) => (parameter >= 0 && parameter <= 63 ? parameter : null)
	}
};
const COMMAND_LIST = Object.values(COMMANDS);

/** @type {Array<[string, number]>} */
export const OPLL_EFFECT_ARRAY_SPECS = COMMAND_LIST.flatMap((command) => [
	/** @type {[string, number]} */ ([command.value, FOLLOW_INSTRUMENT]),
	/** @type {[string, number]} */ ([command.table, NO_TABLE]),
	/** @type {[string, number]} */ ([command.position, 0])
]);

function storeValue(state, channelIndex, command, parameter) {
	state[command.value][channelIndex] = command.decode(parameter) ?? FOLLOW_INSTRUMENT;
}

function tableRows(state, tableIndex) {
	return state.getTable(tableIndex)?.rows ?? [];
}

export function processOpllEffects(state, channelIndex, row) {
	for (const effect of row.effects ?? []) {
		if (effect?.effect !== CHIP_EFFECT) continue;
		const command = COMMANDS[effect.delay];
		if (!command) continue;
		const usesTable = effect.tableIndex >= 0;
		state[command.table][channelIndex] = usesTable ? effect.tableIndex : NO_TABLE;
		state[command.position][channelIndex] = 0;
		const parameter = usesTable
			? (tableRows(state, effect.tableIndex)[0] ?? 0)
			: (effect.parameter ?? 0);
		storeValue(state, channelIndex, command, parameter);
	}
}

export function advanceOpllEffectTables(state, channelIndex) {
	for (const command of COMMAND_LIST) {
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
