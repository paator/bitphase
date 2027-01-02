import type { GlobalStickyRowRead, StickyEffectCommand } from '../base/schema';
import { isAyAutoEnvelopeEffect } from './effects';
import { isPatternEnvelopeShapeSet } from './instrument';
import { firstEnvelopeSlideChannel } from './pt3-effect-commands';

const ARPEGGIO = 'A'.charCodeAt(0);
const DETUNE = 'D'.charCodeAt(0);
const VIBRATO = 'V'.charCodeAt(0);
const SINE_VIBRATO = 'W'.charCodeAt(0);
const SLIDE_UP = 1;
const SLIDE_DOWN = 2;
const PORTAMENTO = 'P'.charCodeAt(0);
const ON_OFF = 6;

function readEnvelopeEffect(value: unknown): StickyEffectCommand | null {
	if (!value || typeof value !== 'object') return null;
	const effect = value as StickyEffectCommand;
	if (typeof effect.effect !== 'number') return null;
	return effect;
}

function envelopeValueOf(patternRow: Record<string, unknown>): number | null {
	const value = patternRow.envelopeValue;
	if (typeof value !== 'number' || Number.isNaN(value)) return null;
	return value;
}

export function ayEnvelopeStickyEffectGroup(effect: StickyEffectCommand): string | null {
	if (effect.effect === DETUNE) return 'detune';
	if (effect.effect === ARPEGGIO) return 'envelope-arpeggio';
	if (effect.effect === VIBRATO || effect.effect === SINE_VIBRATO) return 'envelope-vibrato';
	if (
		effect.effect === SLIDE_UP ||
		effect.effect === SLIDE_DOWN ||
		effect.effect === PORTAMENTO
	) {
		return 'envelope-slide';
	}
	if (effect.effect === ON_OFF) return 'envelope-on-off';
	if (isAyAutoEnvelopeEffect(effect)) {
		if (effect.tableIndex !== undefined && effect.tableIndex >= 0) return 'envelope-auto';
		const parameter = effect.parameter ?? 0;
		const numerator = (parameter >> 4) & 0xf;
		const denominator = parameter & 0xf;
		if (numerator > 0 && denominator > 0) return 'envelope-auto';
	}
	return null;
}

export function readAyEnvelopeSticky(
	patternRow: Record<string, unknown>,
	channelRows: Array<Record<string, unknown> | undefined>
): GlobalStickyRowRead {
	let envelopeEffect = readEnvelopeEffect(patternRow.envelopeEffect);
	for (const row of channelRows) {
		if (!Array.isArray(row?.effects)) continue;
		for (const value of row.effects) {
			const effect = readEnvelopeEffect(value);
			if (effect?.effect === 9 || effect?.effect === 10) {
				envelopeEffect = { ...effect, effect: effect.effect === 9 ? SLIDE_UP : SLIDE_DOWN };
			}
		}
	}
	const effect = envelopeEffect;
	const shapeSet = hasEnvelopeShape(channelRows);
	const envelopeValue = envelopeValueOf(patternRow);
	const hasPortamento =
		effect?.effect === PORTAMENTO && envelopeValue !== null && envelopeValue > 0;
	const closesEarlierGroups =
		(envelopeValue !== null && envelopeValue > 0 && !hasPortamento) ||
		(envelopeValue === 0 && shapeSet);
	return {
		group: effect ? ayEnvelopeStickyEffectGroup(effect) : null,
		effect,
		fieldKey: 'envelopeEffect',
		survivesClose: effect?.effect === DETUNE,
		commandFields: hasPortamento && envelopeValue !== null ? { envelopeValue } : undefined,
		closesEarlierGroups,
		skipFieldKeys: hasPortamento ? ['envelopeValue'] : undefined
	};
}

function hasEnvelopeShape(channelRows: Array<Record<string, unknown> | undefined>): boolean {
	return channelRows.some((row) => {
		const shape = row?.envelopeShape;
		return typeof shape === 'number' && isPatternEnvelopeShapeSet(shape);
	});
}

export function readPt3EnvelopeSticky(
	patternRow: Record<string, unknown>,
	channelRows: Array<Record<string, unknown> | undefined>
): GlobalStickyRowRead {
	if (hasEnvelopeShape(channelRows)) {
		const firstSlideChannel = firstEnvelopeSlideChannel(channelRows);
		return readAyEnvelopeSticky(
			patternRow,
			channelRows.map((row, channel) =>
				row && channel < firstSlideChannel ? { ...row, effects: [] } : row
			)
		);
	}
	return {
		...readAyEnvelopeSticky({ ...patternRow, envelopeValue: undefined }, channelRows),
		skipFieldKeys: ['envelopeValue']
	};
}

export function resolvePt3Instrument(row: Record<string, unknown>): Record<string, unknown> {
	const note = row.note as { name?: number } | undefined;
	return note?.name ? row : { ...row, instrument: 0 };
}
