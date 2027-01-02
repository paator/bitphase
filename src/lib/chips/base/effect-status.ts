import type { Chip } from '../types';
import type { ChipEditorHints } from './editor-hints';
import { formatEffectStatusHint, type EffectStatusHint } from './effect-status-hint';
import type { Pattern } from '../../models/song';
import { isEffectLike, type EffectLike } from '../../utils/type-guards';
import { PatternEffectHandling } from '../../services/pattern/editing/pattern-effect-handling';
import type { ChipSchema } from './schema';
import {
	getChannelEffectSlotIndex,
	isEffectFieldKey,
	resolveSchemaField
} from './channel-effect-columns';

export { formatEffectStatusHint, type EffectStatusHint };

const GENERAL_EFFECT_HINTS: Record<number, EffectStatusHint> = {
	['A'.charCodeAt(0)]: {
		format: 'AXYZ',
		name: 'Arpeggio',
		params: 'X: step length; Y: offset; Z: offset'
	},
	['V'.charCodeAt(0)]: {
		format: 'VXYZ',
		name: 'Vibrato',
		params: 'X: step length; Y: speed; Z: depth'
	},
	['W'.charCodeAt(0)]: {
		format: 'WXYZ',
		name: 'Sine Vibrato',
		params: 'X: step length; Y: speed, F slowest; Z: depth'
	},
	1: { format: '1XYZ', name: 'Slide Down', params: 'X: step length; YZ: step size' },
	2: { format: '2XYZ', name: 'Slide Up', params: 'X: step length; YZ: step size' },
	['P'.charCodeAt(0)]: {
		format: 'PXYZ',
		name: 'Portamento',
		params: 'X: step length; YZ: speed'
	},
	4: { format: '4.XY', name: 'Instrument Position', params: 'XY: tick' },
	5: { format: '5.XY', name: 'Table Position', params: 'XY: row' },
	6: { format: '6.XY', name: 'On/Off', params: 'X: on; Y: off' },
	7: { format: '7.XY', name: 'Note Delay', params: 'XY: ticks' },
	8: { format: '8XYZ', name: 'Volume Slide', params: 'X: step length; Y: up; Z: down' },
	['D'.charCodeAt(0)]: { format: 'D.XY', name: 'Detune', params: 'XY: signed, 80=0' },
	['S'.charCodeAt(0)]: { format: 'S.XY', name: 'Speed', params: 'XY: ticks' },
	['Q'.charCodeAt(0)]: { format: 'Q...', name: 'Song End', params: 'stops after this row' },
	['J'.charCodeAt(0)]: { format: 'J.XY', name: 'Pattern Jump', params: 'XY: next pattern row' }
};

const GENERAL_TABLE_HINTS: Record<number, EffectStatusHint> = {
	['A'.charCodeAt(0)]: {
		format: 'AXTY',
		name: 'Arpeggio',
		params: 'X: step length; Y: table'
	},
	['V'.charCodeAt(0)]: {
		format: 'VXTY',
		name: 'Vibrato',
		params: 'X: step length; Y: table'
	},
	['W'.charCodeAt(0)]: {
		format: 'WXTY',
		name: 'Sine Vibrato',
		params: 'X: step length; Y: table'
	},
	1: { format: '1XTY', name: 'Slide Down', params: 'X: step length; Y: table' },
	2: { format: '2XTY', name: 'Slide Up', params: 'X: step length; Y: table' },
	['P'.charCodeAt(0)]: {
		format: 'PXTY',
		name: 'Portamento',
		params: 'X: step length; Y: table'
	},
	6: { format: '6.TY', name: 'On/Off', params: 'Y: table' },
	8: { format: '8XTY', name: 'Volume Slide', params: 'X: step length; Y: table' },
	['D'.charCodeAt(0)]: { format: 'D.TY', name: 'Detune', params: 'Y: table' },
	['S'.charCodeAt(0)]: { format: 'S.TY', name: 'Speed', params: 'Y: table' }
};

const GENERAL_EFFECT_CODE_ORDER = [
	'A'.charCodeAt(0),
	'V'.charCodeAt(0),
	'W'.charCodeAt(0),
	1,
	2,
	'P'.charCodeAt(0),
	4,
	5,
	6,
	7,
	8,
	'D'.charCodeAt(0),
	'S'.charCodeAt(0),
	'Q'.charCodeAt(0),
	'J'.charCodeAt(0)
];

function usesTableSyntax(effect: EffectLike): boolean {
	return effect.tableIndex !== undefined && effect.tableIndex >= 0;
}

export function describeGeneralEffect(
	effect: EffectLike,
	mapHint?: (hint: EffectStatusHint) => EffectStatusHint
): string | null {
	if (PatternEffectHandling.isEmptyEffect(effect)) return null;
	const hint = usesTableSyntax(effect)
		? (GENERAL_TABLE_HINTS[effect.effect] ?? GENERAL_EFFECT_HINTS[effect.effect])
		: GENERAL_EFFECT_HINTS[effect.effect];
	return hint ? formatEffectStatusHint(mapHint ? mapHint(hint) : hint) : null;
}

export function describePatternEffect(
	effect: EffectLike | null | undefined,
	hints: Pick<ChipEditorHints, 'describeEffect'> | undefined
): string | null {
	if (!effect || PatternEffectHandling.isEmptyEffect(effect)) return null;
	return hints?.describeEffect?.(effect) ?? describeGeneralEffect(effect);
}

export function listGeneralEffectStatusHints(): EffectStatusHint[] {
	const hints: EffectStatusHint[] = [];
	for (const code of GENERAL_EFFECT_CODE_ORDER) {
		const inline = GENERAL_EFFECT_HINTS[code];
		if (inline) hints.push(inline);
		const table = GENERAL_TABLE_HINTS[code];
		if (table) hints.push(table);
	}
	return hints;
}

export function listPatternEffectStatusHints(
	hints?: Pick<ChipEditorHints, 'listEffectStatusHints'>
): EffectStatusHint[] {
	return [...listGeneralEffectStatusHints(), ...(hints?.listEffectStatusHints?.() ?? [])];
}

export type EffectStatusSection = {
	id: string;
	title: string;
	hints: EffectStatusHint[];
};

export function listPatternEffectStatusSections(
	chips: Array<Pick<Chip, 'name' | 'type' | 'hints'>> = []
): EffectStatusSection[] {
	const sections: EffectStatusSection[] = [
		{ id: 'general', title: 'General', hints: listGeneralEffectStatusHints() }
	];
	const seen = new Set<string>();
	for (const chip of chips) {
		if (seen.has(chip.type)) continue;
		seen.add(chip.type);
		const hints = chip.hints.listEffectStatusHints?.() ?? [];
		if (hints.length === 0) continue;
		sections.push({ id: chip.type, title: chip.name, hints });
	}
	return sections;
}

export function listPatternEffectStatusLines(
	hints?: Pick<ChipEditorHints, 'listEffectStatusHints'>
): string[] {
	return listPatternEffectStatusHints(hints).map(formatEffectStatusHint);
}

export function getEffectFromPattern(
	pattern: Pattern,
	rowIndex: number,
	fieldKey: string,
	channelIndex: number,
	schema?: ChipSchema
): EffectLike | null {
	if (!isEffectFieldKey(fieldKey, schema)) return null;
	if (rowIndex < 0 || rowIndex >= pattern.length) return null;

	const field = schema ? resolveSchemaField(schema, fieldKey) : undefined;
	if (field?.storesEffect && schema?.globalFields?.[fieldKey]) {
		const value = pattern.patternRows[rowIndex]?.[fieldKey];
		return isEffectLike(value) ? value : null;
	}

	const slot = getChannelEffectSlotIndex(fieldKey);
	if (slot === null) return null;
	const row = pattern.channels[channelIndex]?.rows[rowIndex];
	const value = row?.effects?.[slot];
	return isEffectLike(value) ? value : null;
}
