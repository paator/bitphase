import { VirtualChannelMixer } from '../tracker/virtual-channel-mixer.js';

/**
 * @template {{ channels: { key: boolean }[], model: { copy: (source: any, target: any) => void } }} RegisterState
 */
export class YmfmVirtualChannelMixer extends VirtualChannelMixer {
	/**
	 * @param {number} channelCount
	 * @param {(channelCount: number) => RegisterState} createRegisterState
	 * @param {{
	 *   copyGlobals?: (source: RegisterState, target: RegisterState) => void,
	 *   roles?: Record<string, (source: any, target: any) => void>
	 * }} [options]
	 */
	constructor(channelCount, createRegisterState, { copyGlobals, roles = {} } = {}) {
		super({
			defaultHwChannelCount: channelCount,
			createHardwareState: createRegisterState,
			resetHardwareState() {},
			copyGlobals,
			isChannelActive: (index, registerState) => registerState.channels[index]?.key === true,
			copyChannel(sourceState, sourceIndex, targetState, targetIndex) {
				const source = sourceState.channels[sourceIndex];
				const target = targetState.channels[targetIndex];
				if (source && target) targetState.model.copy(source, target);
			},
			claimsVirtualChannelRole: (roleId) => Object.hasOwn(roles, roleId),
			applyVirtualChannelRole(roleId, sourceState, sourceIndex, targetState, targetIndex) {
				roles[roleId](sourceState.channels[sourceIndex], targetState.channels[targetIndex]);
			}
		});
	}

	/** @returns {RegisterState} */
	resolve(registerState, playbackState) {
		return this.hasVirtualChannels() ? this.merge(registerState, playbackState) : registerState;
	}
}
