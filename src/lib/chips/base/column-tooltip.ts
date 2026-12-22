import { EffectField } from '../../services/pattern/editing/effect-field';
import type { Table } from '../../models/project';
import type { NoteName } from '../../models/song';
import { isEffectLike, isNumber } from '../../utils/type-guards';
import { formatNoteFromEnum } from '../../utils/note-utils';
import { numberToInstrumentId } from '../../utils/instrument-id';
import { formatRowEditorNumber } from '../../utils/row-editor-numeric';
import { describePatternEffect } from './effect-status';
import { formatHex, formatSymbol } from './field-formatters';
import {
	getChannelEffectColumnLabel,
	fieldStoresEffect,
	resolveSchemaField
} from './channel-effect-columns';
import type { InstrumentMacroValueTooltip } from './instrument-macros';
import type { ChipField, ChipSchema } from './schema';
import type { ChipEditorHints } from './editor-hints';

export type PatternColumnTooltip = {
	label: string;
	accentColor: string;
	value?: string;
	detail?: string;
	rich?: InstrumentMacroValueTooltip | null;
};

export type PatternFieldTooltipContext = {
	tables?: readonly Table[];
	instruments?: readonly { id: string; name: string }[];
	asHex?: boolean;
	describeEffect?: ChipEditorHints['describeEffect'];
	displayEffect?: ChipEditorHints['displayEffect'];
};

const TABLE_PREVIEW_LIMIT = 48;

function humanizeFieldKey(fieldKey: string): string {
	return fieldKey
		.replace(/([a-z])([A-Z])/g, '$1 $2')
		.replace(/([A-Za-z])(\d+)/g, '$1 $2')
		.split(' ')
		.filter((word) => word.length > 0)
		.map((word) => word.charAt(0).toUpperCase() + word.slice(1))
		.join(' ');
}

export function patternFieldName(schema: ChipSchema, fieldKey: string): string {
	const effectLabel = getChannelEffectColumnLabel(fieldKey);
	if (effectLabel) return effectLabel;
	const field = resolveSchemaField(schema, fieldKey);
	return field?.label ?? humanizeFieldKey(field?.key ?? fieldKey);
}

function patternFieldAccent(color: string | undefined): string {
	if (!color) return 'var(--color-pattern-text)';
	const kebab = color.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`);
	return `var(--color-${kebab})`;
}

function formatCellValue(
	field: ChipField,
	value: unknown,
	displayEffect: ChipEditorHints['displayEffect']
): string {
	if (fieldStoresEffect(field, field.key)) {
		return EffectField.formatValue(displayEffect?.(value) ?? value) ?? '....';
	}
	if (field.type === 'note') {
		if (value && typeof value === 'object' && 'name' in value && 'octave' in value) {
			const note = value as { name: NoteName; octave: number };
			return formatNoteFromEnum(note.name, note.octave);
		}
		return '---';
	}
	if (field.type === 'hex') {
		return formatHex(isNumber(value) ? value : null, field.length, field.allowZeroValue);
	}
	if (field.type === 'symbol') {
		return formatSymbol(isNumber(value) ? value : null, field.length, field.allowZeroValue);
	}
	if (value === null || value === undefined || value === '') {
		return '.'.repeat(Math.max(1, field.length));
	}
	return String(value);
}

function tableById(tables: readonly Table[] | undefined, id: number): Table | undefined {
	return tables?.find((table) => table.id === id);
}

function formatTableContent(table: Table | undefined, asHex: boolean): string {
	if (!table) return '';
	const shown = table.rows.slice(0, TABLE_PREVIEW_LIMIT);
	const values = shown.map((row) => formatRowEditorNumber(row, asHex)).join(' ');
	const truncated = table.rows.length > TABLE_PREVIEW_LIMIT ? ' …' : '';
	const name = table.name.trim();
	const loop =
		table.loop > 0 && table.loop < table.rows.length
			? `loop ${formatRowEditorNumber(table.loop, asHex)}`
			: '';
	return [name, `${values}${truncated}`, loop].filter((line) => line.length > 0).join('\n');
}

function patternFieldDetail(
	field: ChipField,
	value: unknown,
	context: PatternFieldTooltipContext | undefined
): string {
	if (fieldStoresEffect(field, field.key)) {
		const effect = isEffectLike(value) ? value : null;
		const described = describePatternEffect(effect, {
			describeEffect: context?.describeEffect
		});
		const table =
			effect?.tableIndex !== undefined && effect.tableIndex >= 0
				? formatTableContent(
						tableById(context?.tables, effect.tableIndex),
						context?.asHex ?? false
					)
				: '';
		return [described, table].filter((line) => line && line.length > 0).join('\n');
	}
	if (field.key === 'table' && isNumber(value) && value > 0) {
		return formatTableContent(tableById(context?.tables, value - 1), context?.asHex ?? false);
	}
	if (field.key === 'instrument' && isNumber(value) && value > 0) {
		const id = numberToInstrumentId(value);
		const name = context?.instruments
			?.find((instrument) => instrument.id.toUpperCase().padStart(2, '0') === id)
			?.name.trim();
		return name ?? '';
	}
	return '';
}

export function patternFieldTooltip(
	schema: ChipSchema,
	fieldKey: string,
	value?: unknown,
	context?: PatternFieldTooltipContext
): PatternColumnTooltip {
	const field = resolveSchemaField(schema, fieldKey);
	const detail = field ? patternFieldDetail(field, value, context) : '';
	return {
		label: patternFieldName(schema, fieldKey),
		accentColor: patternFieldAccent(field?.color),
		value: field ? formatCellValue(field, value, context?.displayEffect) : undefined,
		...(detail ? { detail } : {})
	};
}
