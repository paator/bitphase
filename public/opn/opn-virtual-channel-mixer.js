import { YmfmVirtualChannelMixer } from '../ymfm/ymfm-virtual-channel-mixer.js';
import OpnRegisterState from './opn-register-state.js';
import {
	OPN_ALGORITHM_BYTE,
	OPN_CSM_ROLE,
	OPN_FM_CHANNEL_COUNT,
	OPN_OPERATOR_ROLES
} from './opn-constants.js';

/** @typedef {import('./opn-register-state.js').OpnChannelState} OpnChannelState */

/**
 * @param {OpnChannelState} source
 * @param {OpnChannelState} target
 * @param {number} operator
 */
function takeOperator(source, target, operator) {
	target.operatorSources[operator] = source;
	if (!target.keyId) target.voice[OPN_ALGORITHM_BYTE] = source.voice[OPN_ALGORITHM_BYTE];
}

const OPN_ROLES = {
	...Object.fromEntries(
		OPN_OPERATOR_ROLES.map((role, operator) => [
			role,
			(source, target) => takeOperator(source, target, operator)
		])
	),
	[OPN_CSM_ROLE]: (source, target) => {
		target.csmSource = source;
	}
};

/** @extends {YmfmVirtualChannelMixer<OpnRegisterState>} */
class OpnVirtualChannelMixer extends YmfmVirtualChannelMixer {
	constructor() {
		super(OPN_FM_CHANNEL_COUNT, (channelCount) => new OpnRegisterState(channelCount), {
			roles: OPN_ROLES
		});
	}
}

export default OpnVirtualChannelMixer;
