import { EffectType, NoteName, type Pattern } from '../../models/song';
import { clampPt3Positions } from './pt3-positions';

const FIRST_VERSION_WITH_SLIDE_FROM_CURRENT_PITCH = 6;
const FIRST_VERSION_WITH_SINGLE_STEP_SLIDES = 7;

function minorVersion(version: string): number | null {
	const match = /^3\.(\d)/.exec(version);
	return match ? Number(match[1]) : null;
}

export function upgradePatternsToPt37(patterns: Pattern[], version: string): void {
	clampPt3Positions(patterns);
	const minor = minorVersion(version);
	if (minor === null || minor >= FIRST_VERSION_WITH_SINGLE_STEP_SLIDES) return;
	for (const { channels } of patterns) {
		for (const row of channels.flatMap(({ rows }) => rows)) {
			for (const [slot, effect] of row.effects.entries()) {
				if (!effect) continue;
				const isToneSlide =
					effect.effect === EffectType.SlideUp || effect.effect === EffectType.SlideDown;
				if (isToneSlide && effect.delay === 0) effect.parameter = 0;
				if (
					effect.effect === EffectType.Portamento &&
					row.note.name === NoteName.None &&
					minor < FIRST_VERSION_WITH_SLIDE_FROM_CURRENT_PITCH
				) {
					row.effects[slot] = null;
				}
			}
		}
	}
}
