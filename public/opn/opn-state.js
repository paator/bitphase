import { OPN_DEFAULT_CLOCK, OPN_FM_CHANNEL_COUNT, OPN_LEVEL_MAX } from './opn-constants.js';
import { OPN_EFFECTS } from './opn-effects.js';
import { OPN_PITCH } from './opn-pitch.js';
import { YmfmState } from '../ymfm/ymfm-state.js';

const OPN_STATE_CHIP = {
	pitch: OPN_PITCH,
	clockRate: OPN_DEFAULT_CLOCK,
	effects: OPN_EFFECTS,
	volumeMax: OPN_LEVEL_MAX
};

class OpnState extends YmfmState {
	constructor(sharedTimeline = null, channelCount = OPN_FM_CHANNEL_COUNT) {
		super(OPN_STATE_CHIP, channelCount, sharedTimeline);
	}
}

export default OpnState;
