import { EffectType, type Effect, type Pattern } from '../../models/song';
import { isEffectLike, type EffectLike } from '../../utils/type-guards';

function isZeroDelaySlide(value: unknown): value is EffectLike {
	if (!isEffectLike(value) || value.delay) return false;
	const isSlide = value.effect === EffectType.SlideUp || value.effect === EffectType.SlideDown;
	return isSlide && (Boolean(value.parameter) || (value.tableIndex ?? -1) >= 0);
}

export function findZeroDelaySlides(patterns: readonly Pattern[]): EffectLike[] {
	return patterns.flatMap(({ channels, patternRows }) => {
		const channelEffects: (Effect | null)[] = channels.flatMap(({ rows }) =>
			rows.flatMap(({ effects }) => effects)
		);
		const globalValues = patternRows.flatMap((row) => Object.values(row));
		return [...channelEffects, ...globalValues].filter(isZeroDelaySlide);
	});
}

export function writeExplicitSlideDelays(patterns: readonly Pattern[]): void {
	for (const slide of findZeroDelaySlides(patterns)) slide.delay = 1;
}
