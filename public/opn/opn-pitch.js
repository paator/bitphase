import { FmPitch } from '../ymfm/fm-pitch.js';
import { OPN_CLOCK_DIVIDER } from './opn-constants.js';

export const OPN_PITCH = new FmPitch({
	fnumMax: 2047,
	phaseBits: 21,
	clockDivider: OPN_CLOCK_DIVIDER
});
