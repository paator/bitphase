export const COMMAND_DELAY_STYLE_SETTING = 'commandDelayStyle';

export enum CommandDelayStyle {
	Bitphase = 'bitphase',
	VortexTracker = 'vortexTracker'
}

export function parseCommandDelayStyle(value: unknown): CommandDelayStyle {
	return value === CommandDelayStyle.Bitphase
		? CommandDelayStyle.Bitphase
		: CommandDelayStyle.VortexTracker;
}
