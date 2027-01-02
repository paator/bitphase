import { OPLL_FM_CHANNEL_COUNT, OPLL_NTSC_CLOCK } from './opll-constants.js';
import { OPLL_EFFECTS } from './opll-effects.js';
import { OPLL_PITCH } from './opll-pitch.js';
import { YmfmState } from '../ymfm/ymfm-state.js';

const OPLL_STATE_CHIP = {
	pitch: OPLL_PITCH,
	clockRate: OPLL_NTSC_CLOCK,
	effects: OPLL_EFFECTS
};

class OpllState extends YmfmState {
	constructor(sharedTimeline = null, channelCount = OPLL_FM_CHANNEL_COUNT) {
		super(OPLL_STATE_CHIP, channelCount, sharedTimeline);
	}
}

export default OpllState;
