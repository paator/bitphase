import type { ChipEditorHints } from '../base/editor-hints';
import type { ChipSchema, StickyEffectCommand } from '../base/schema';
import { formatEffectStatusHint, type EffectStatusHint } from '../base/effect-status-hint';

const CHIP_EFFECT = 'E'.charCodeAt(0);
const TARGET_NIBBLE_SHIFT = 4;

export type YmfmEffectHint = {
	group: string;
	hint: EffectStatusHint;
	tableHint: EffectStatusHint;
	targetShift: number | null;
};

export type FmEffectDescription = {
	code: string;
	name: string;
	description: string;
	parameter: string;
	table: string;
	example: string;
};

export function ymfmEffectHint(
	subcommand: number,
	group: string,
	name: string,
	params: string,
	hasTargets = false,
	targetShift = TARGET_NIBBLE_SHIFT
): YmfmEffectHint {
	const code = `E${subcommand.toString(16).toUpperCase()}`;
	return {
		group,
		hint: { format: `${code}XY`, name, params },
		tableHint: { format: `${code}TY`, name, params: 'Y: table' },
		targetShift: hasTargets ? targetShift : null
	};
}

type ChipEffect = { effect: number; delay: number; tableIndex?: number };

function usesTable(effect: { tableIndex?: number }): boolean {
	return effect.tableIndex !== undefined && effect.tableIndex >= 0;
}

export class YmfmEffectHints {
	readonly editorHints: Pick<ChipEditorHints, 'describeEffect' | 'listEffectStatusHints'> = {
		describeEffect: (effect) => this.describe(effect),
		listEffectStatusHints: () =>
			Object.values(this.commands).flatMap(({ hint, tableHint }) => [hint, tableHint])
	};

	readonly stickyEffects: Pick<
		ChipSchema,
		'stickyChannelEffectGroup' | 'stickyChannelEffectIsShared'
	> = {
		stickyChannelEffectGroup: (effect) => this.stickyGroup(effect),
		stickyChannelEffectIsShared: (group) => group === this.sharedGroup
	};

	constructor(
		private readonly commands: Readonly<Record<number, YmfmEffectHint>>,
		private readonly sharedGroup?: string
	) {}

	private commandOf({ effect, delay }: ChipEffect): YmfmEffectHint | undefined {
		return effect === CHIP_EFFECT ? this.commands[delay] : undefined;
	}

	private describe(effect: ChipEffect): string | null {
		const found = this.commandOf(effect);
		if (!found) return null;
		return formatEffectStatusHint(usesTable(effect) ? found.tableHint : found.hint);
	}

	private stickyGroup(effect: StickyEffectCommand): string | null {
		const found = this.commandOf(effect);
		if (!found) return null;
		if (found.targetShift === null) return found.group;
		const target = usesTable(effect)
			? 'table'
			: String((effect.parameter ?? 0) >> found.targetShift);
		return `${found.group}-${target}`;
	}
}
