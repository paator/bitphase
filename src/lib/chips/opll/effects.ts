import type { StickyEffectCommand } from '../base/schema';
import { formatEffectStatusHint, type EffectStatusHint } from '../base/effect-status';

const CHIP_EFFECT = 'E'.charCodeAt(0);

const DRUM_SWITCH_GROUP = 'opll-drum-switch';

type OpllCommand = {
	group: string;
	hint: EffectStatusHint;
	tableHint: EffectStatusHint;
	hasTargets: boolean;
};

function command(
	subcommand: number,
	group: string,
	name: string,
	params: string,
	hasTargets = false
): OpllCommand {
	const code = `E${subcommand.toString(16).toUpperCase()}`;
	return {
		group,
		hint: { format: `${code}XY`, name, params },
		tableHint: { format: `${code}TY`, name, params: 'Y: table' },
		hasTargets
	};
}

function operatorCommand(
	subcommand: number,
	group: string,
	name: string,
	values: string
): OpllCommand {
	const params = `X: 0 both, 1 modulator, 2 carrier, 3 instrument; Y: ${values}`;
	return command(subcommand, group, name, params, true);
}

const COMMANDS: Record<number, OpllCommand> = {
	1: command(1, 'opll-patch', 'Patch', 'XY: 01-0F built-in patch, 00 instrument'),
	2: command(2, 'opll-sustain', 'Sustain', 'XY: 00 off, 01 on, 02 instrument'),
	3: command(3, 'opll-level', 'Modulator Level', 'XY: 00 bright - 3F dull, 40 instrument'),
	4: command(4, DRUM_SWITCH_GROUP, 'Drum Mode', 'XY: 00 FM 7-9, 01 drums'),
	5: command(
		5,
		'opll-feedback-half-sine',
		'Feedback / Half Sine',
		'X: 0 feedback, half sine 1 modulator, 2 carrier, 3 instrument, 4 both; Y: 0-7 feedback, 0 off, 1 on',
		true
	),
	6: operatorCommand(6, 'opll-multiplier', 'Multiplier', '0-F'),
	7: operatorCommand(7, 'opll-attack', 'Attack', '0-F'),
	8: operatorCommand(8, 'opll-decay', 'Decay', '0-F'),
	9: operatorCommand(9, 'opll-sustain-level', 'Sustain Level', '0 loud - F quiet'),
	10: operatorCommand(10, 'opll-release', 'Release', '0-F'),
	11: operatorCommand(11, 'opll-hold', 'Hold', '0 off, 1 on'),
	12: operatorCommand(12, 'opll-key-rate', 'Key Rate', '0 off, 1 on'),
	13: operatorCommand(13, 'opll-key-scale', 'Key Scale', '0-3'),
	14: operatorCommand(14, 'opll-tremolo', 'Tremolo', '0 off, 1 on'),
	15: operatorCommand(15, 'opll-vibrato', 'Vibrato', '0 off, 1 on')
};

function commandOf(effect: { effect: number; delay: number }): OpllCommand | undefined {
	return effect.effect === CHIP_EFFECT ? COMMANDS[effect.delay] : undefined;
}

function usesTable(effect: { tableIndex?: number }): boolean {
	return effect.tableIndex !== undefined && effect.tableIndex >= 0;
}

function targetOf(effect: StickyEffectCommand): string {
	return usesTable(effect) ? 'table' : String((effect.parameter ?? 0) >> 4);
}

export function opllStickyChannelEffectGroup(effect: StickyEffectCommand): string | null {
	const found = commandOf(effect);
	if (!found) return null;
	return found.hasTargets ? `${found.group}-${targetOf(effect)}` : found.group;
}

export function opllStickyChannelEffectIsShared(group: string): boolean {
	return group === DRUM_SWITCH_GROUP;
}

export function describeOpllEffect(effect: {
	effect: number;
	delay: number;
	tableIndex?: number;
}): string | null {
	const found = commandOf(effect);
	if (!found) return null;
	return formatEffectStatusHint(usesTable(effect) ? found.tableHint : found.hint);
}

export function listOpllEffectStatusHints(): EffectStatusHint[] {
	return Object.values(COMMANDS).flatMap(({ hint, tableHint }) => [hint, tableHint]);
}
