const CHIP_EFFECT = 'E'.charCodeAt(0);
const FOLLOW_INSTRUMENT = -1;
const NO_TABLE = -1;

/** @type {Record<number, { value: string, table: string, position: string, isShared?: boolean, decode: (parameter: number) => number | null }>} */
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
	},
	4: {
		value: 'drumSwitch',
		table: 'drumSwitchTable',
		position: 'drumSwitchTablePosition',
		isShared: true,
		decode: (parameter) => (parameter === 0 || parameter === 1 ? parameter : null)
	}
};
const COMMAND_LIST = Object.values(COMMANDS);
const SHARED_COMMANDS = COMMAND_LIST.filter((command) => command.isShared);
const CHANNEL_COMMANDS = COMMAND_LIST.filter((command) => !command.isShared);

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

export function opllDrumsSwitchedOff(state) {
	return state.drumSwitch[0] === 0;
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
