import { isEffectLike } from '../../utils/type-guards';
import { Effect, EffectType, type Pattern, type Row } from '../../models/song';
import type { EffectStatusHint } from '../base/effect-status';
import { isPatternEnvelopeShapeSet } from './instrument';

const PT3_PORTAMENTO = 3;
const PT3_SPEED = 0xb;

export function isEnvelopeSlide(effect: number): boolean {
	return effect === EffectType.EnvelopeSlideUp || effect === EffectType.EnvelopeSlideDown;
}

export function firstEnvelopeSlideChannel(
	channelRows: readonly (Record<string, unknown> | undefined)[]
): number {
	const lastEnvelope = channelRows.findLastIndex((row) => {
		const shape = row?.envelopeShape;
		return typeof shape === 'number' && isPatternEnvelopeShapeSet(shape);
	});
	return Math.max(0, lastEnvelope);
}

export function toPt3EditorEffect(effect: Effect | null): Effect | null {
	switch (effect?.effect) {
		case EffectType.Portamento:
			return new Effect(PT3_PORTAMENTO, effect.delay, effect.parameter, effect.tableIndex);
		case EffectType.Speed:
			return new Effect(PT3_SPEED, 0, effect.parameter, effect.tableIndex);
		default:
			return effect;
	}
}

export function normalizePt3CommandNumber(effect: Effect | null): Effect | null {
	switch (effect?.effect) {
		case PT3_PORTAMENTO:
			return new Effect(
				EffectType.Portamento,
				effect.delay,
				effect.parameter,
				effect.tableIndex
			);
		case PT3_SPEED:
			return new Effect(EffectType.Speed, 0, effect.parameter, effect.tableIndex);
		default:
			return effect;
	}
}

export function fromPt3EditorEffect(effect: Effect | null): Effect | null {
	return effect?.effect === EffectType.Arpeggio
		? new Effect(
				EffectType.EnvelopeSlideDown,
				effect.delay,
				effect.parameter,
				effect.tableIndex
			)
		: normalizePt3CommandNumber(effect);
}

export function normalizePt3PatternCommandNumbers(pattern: Pattern): void {
	for (const { rows } of pattern.channels) {
		for (const row of rows) row.effects = row.effects.map(normalizePt3CommandNumber);
	}
}

export function restoreAyEnvelopeSlides(pattern: Pattern): void {
	for (const [index, global] of pattern.patternRows.entries()) {
		const slides: { row: Row; slot: number; effect: Effect }[] = [];
		const channelRows = pattern.channels.map(({ rows }) => rows[index]);
		const firstChannel = firstEnvelopeSlideChannel(channelRows);
		for (const [channel, row] of channelRows.entries()) {
			if (!row) continue;
			for (const [slot, effect] of row.effects.entries()) {
				if (!effect || !isEnvelopeSlide(effect.effect)) continue;
				if (channel < firstChannel) row.effects[slot] = null;
				else slides.push({ row, slot, effect });
			}
		}
		if (slides.length !== 1 || isEffectLike(global.envelopeEffect)) continue;
		const [{ row, slot, effect }] = slides;
		global.envelopeEffect = new Effect(
			effect.effect === EffectType.EnvelopeSlideUp
				? EffectType.SlideUp
				: EffectType.SlideDown,
			effect.delay,
			effect.parameter,
			effect.tableIndex
		);
		row.effects[slot] = null;
	}
}

export function pt3EffectStatusHint(hint: EffectStatusHint): EffectStatusHint {
	const code = hint.format[0];
	if (code === 'P') return { ...hint, format: '3' + hint.format.slice(1) };
	if (code === 'S') return { ...hint, format: 'B' + hint.format.slice(1) };
	if (code === '5') return { ...hint, name: 'Ornament Position' };
	return hint;
}
