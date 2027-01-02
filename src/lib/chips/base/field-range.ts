import type { ChipField, ChipSchema, FieldType } from './schema';

const FIELD_RADIX: Partial<Record<FieldType, number>> = { hex: 16, symbol: 36, dec: 10 };
const DEFAULT_VOLUME_MAX = 15;

export function fieldMaxValue(field: Pick<ChipField, 'type' | 'length' | 'max'>): number {
	if (field.max !== undefined) return field.max;
	const radix = FIELD_RADIX[field.type];
	return radix ? radix ** Math.max(1, field.length) - 1 : 0;
}

export function volumeMaxForSchema(schema: ChipSchema): number {
	const volume = Object.values(schema.fields).find((field) => field.amplitude);
	return volume ? fieldMaxValue(volume) : DEFAULT_VOLUME_MAX;
}

export function hexDigitCount(max: number): number {
	return max.toString(16).length;
}

export function formatHexLevel(level: number, max: number): string {
	return level.toString(16).toUpperCase().padStart(hexDigitCount(max), '0');
}
