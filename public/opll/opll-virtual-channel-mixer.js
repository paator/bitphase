import { VirtualChannelMixer } from '../tracker/virtual-channel-mixer.js';
import OpllRegisterState, { copyOpllChannel } from './opll-register-state.js';
import { OPLL_FM_CHANNEL_COUNT } from './opll-constants.js';

const OPLL_VIRTUAL_CHANNEL_ADAPTERS = {
	defaultHwChannelCount: OPLL_FM_CHANNEL_COUNT,
	createHardwareState(hwChannelCount) {
		return new OpllRegisterState(hwChannelCount);
	},
	resetHardwareState() {},
	copyGlobals(sourceState, targetState) {
		targetState.drumsOff = sourceState.drumsOff;
	},
	isChannelActive(index, registerState) {
		return registerState.channels[index]?.key === true;
	},
	copyChannel(sourceState, sourceIndex, targetState, targetIndex) {
		const source = sourceState.channels[sourceIndex];
		const target = targetState.channels[targetIndex];
		if (source && target) copyOpllChannel(source, target);
	}
};

class OpllVirtualChannelMixer extends VirtualChannelMixer {
	constructor() {
		super(OPLL_VIRTUAL_CHANNEL_ADAPTERS);
	}

	/** @returns {OpllRegisterState} */
	resolve(registerState, playbackState) {
		return this.hasVirtualChannels() ? this.merge(registerState, playbackState) : registerState;
	}
}

export default OpllVirtualChannelMixer;
