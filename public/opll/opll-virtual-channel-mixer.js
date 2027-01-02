import { YmfmVirtualChannelMixer } from '../ymfm/ymfm-virtual-channel-mixer.js';
import OpllRegisterState from './opll-register-state.js';
import { OPLL_FM_CHANNEL_COUNT } from './opll-constants.js';

/** @extends {YmfmVirtualChannelMixer<OpllRegisterState>} */
class OpllVirtualChannelMixer extends YmfmVirtualChannelMixer {
	constructor() {
		super(OPLL_FM_CHANNEL_COUNT, (channelCount) => new OpllRegisterState(channelCount), {
			copyGlobals(source, target) {
				target.drumsOff = source.drumsOff;
			}
		});
	}
}

export default OpllVirtualChannelMixer;
