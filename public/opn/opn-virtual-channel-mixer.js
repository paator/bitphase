import { YmfmVirtualChannelMixer } from '../ymfm/ymfm-virtual-channel-mixer.js';
import OpnRegisterState from './opn-register-state.js';
import {
	OPN_ALGORITHM_BYTE,
	OPN_CSM_ROLE,
	OPN_EXTENDED_CHANNEL,
	OPN_FM_CHANNEL_COUNT,
	OPN_OPERATOR_ROLES
} from './opn-constants.js';

/** @typedef {import('./opn-register-state.js').OpnChannelState} OpnChannelState */

/**
 * @param {OpnChannelState} source
 * @param {OpnChannelState} target
 */
function lendAlgorithm(source, target) {
	if (!target.keyId) target.voice[OPN_ALGORITHM_BYTE] = source.voice[OPN_ALGORITHM_BYTE];
}

const OPN_ROLES = {
	...Object.fromEntries(OPN_OPERATOR_ROLES.map((role) => [role, lendAlgorithm])),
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
		/** @type {{ column: number, operator: number }[]} */
		this.operatorColumns = [];
		this.isFullySplit = false;
	}

	configure(virtualChannelMap, hwChannelCount, virtualChannelRoles) {
		super.configure(virtualChannelMap, hwChannelCount, virtualChannelRoles);
		const { hwIndex, virtualIndices } = this.groups[OPN_EXTENDED_CHANNEL];
		const roles = virtualIndices.map((_, index) => this._roleId(hwIndex, index));
		this.isFullySplit = !roles.includes(null);
		this.operatorColumns = virtualIndices
			.map((column, index) => ({
				column,
				operator: OPN_OPERATOR_ROLES.indexOf(roles[index])
			}))
			.filter(({ operator }) => operator >= 0);
	}

	/**
	 * @param {OpnChannelState} column
	 * @param {OpnChannelState} channel
	 */
	_ownsOperator(column, channel) {
		return this.isFullySplit || column.key || column.keyId > channel.keyId;
	}

	merge(registerState, playbackState) {
		const merged = super.merge(registerState, playbackState);
		const channel = merged.channels[OPN_EXTENDED_CHANNEL];
		if (!channel) return merged;
		const { operatorSources } = channel;
		for (const { column, operator } of this.operatorColumns) {
			const source = registerState.channels[column];
			if (source && this._ownsOperator(source, channel)) operatorSources[operator] = source;
		}
		if (this.isFullySplit && operatorSources.every(Boolean)) {
			channel.key = operatorSources.some((source) => source?.key);
		}
		return merged;
	}
}

export default OpnVirtualChannelMixer;
