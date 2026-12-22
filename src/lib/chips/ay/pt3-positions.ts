import { EffectType, type Effect, type Pattern } from '../../models/song';

export const MAX_PT3_SAMPLE_POSITION = 0x3f;
export const MAX_PT3_ORNAMENT_POSITION = 0xfe;

function maxPosition(effect: Effect): number {
	if (effect.effect === EffectType.SamplePosition) return MAX_PT3_SAMPLE_POSITION;
	if (effect.effect === EffectType.OrnamentPosition) return MAX_PT3_ORNAMENT_POSITION;
	return Infinity;
}

export function exceedsPt3Position(effect: Effect | null): boolean {
	return effect !== null && effect.parameter > maxPosition(effect);
}

export function clampPt3Positions(patterns: readonly Pattern[]): void {
	for (const row of patterns.flatMap(({ channels }) => channels.flatMap(({ rows }) => rows))) {
		for (const effect of row.effects) {
			if (effect) effect.parameter = Math.min(effect.parameter, maxPosition(effect));
		}
	}
}
