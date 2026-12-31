import type { StickyEffectCommand } from '../base/schema';
import { formatEffectStatusHint, type EffectStatusHint } from '../base/effect-status';

const CHIP_EFFECT = 'E'.charCodeAt(0);

const DRUM_SWITCH_GROUP = 'opll-drum-switch';

type OpllCommand = { group: string; hint: EffectStatusHint; tableHint: EffectStatusHint };

function command(subcommand: number, group: string, name: string, params: string): OpllCommand {
	return {
		group,
		hint: { format: `E${subcommand}XY`, name, params },
		tableHint: { format: `E${subcommand}TY`, name, params: 'Y: table' }
	};
}

const COMMANDS: Record<number, OpllCommand> = {
	1: command(1, 'opll-patch', 'Patch', 'XY: 01-0F built-in patch, 00 instrument'),
	2: command(2, 'opll-sustain', 'Sustain', 'XY: 00 off, 01 on, 02 instrument'),
	3: command(3, 'opll-level', 'Modulator Level', 'XY: 00 bright - 3F dull, 40 instrument'),
	4: command(4, DRUM_SWITCH_GROUP, 'Drum Mode', 'XY: 00 FM 7-9, 01 drums')
};

function commandOf(effect: { effect: number; delay: number }): OpllCommand | undefined {
	return effect.effect === CHIP_EFFECT ? COMMANDS[effect.delay] : undefined;
}

export function opllStickyChannelEffectGroup(effect: StickyEffectCommand): string | null {
	return commandOf(effect)?.group ?? null;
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
	const usesTable = effect.tableIndex !== undefined && effect.tableIndex >= 0;
	return formatEffectStatusHint(usesTable ? found.tableHint : found.hint);
}

export function listOpllEffectStatusHints(): EffectStatusHint[] {
	return Object.values(COMMANDS).flatMap(({ hint, tableHint }) => [hint, tableHint]);
}
