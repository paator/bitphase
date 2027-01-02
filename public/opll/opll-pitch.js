import { FmPitch } from '../ymfm/fm-pitch.js';
import { OPLL_CLOCK_DIVIDER } from './opll-constants.js';

export const OPLL_PITCH = new FmPitch({
	fnumMax: 511,
	phaseBits: 19,
	clockDivider: OPLL_CLOCK_DIVIDER
});
