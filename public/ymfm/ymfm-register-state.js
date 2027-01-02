/**
 * @template Channel
 * @typedef {{ create: () => Channel, copy: (source: Channel, target: Channel) => void }} YmfmChannelModel
 */

/** @template Channel */
export class YmfmRegisterState {
	/**
	 * @param {YmfmChannelModel<Channel>} model
	 * @param {number} channelCount
	 */
	constructor(model, channelCount) {
		this.model = model;
		this.channelCount = channelCount;
		this.silentChannel = model.create();
		this.channels = Array.from({ length: channelCount }, () => model.create());
	}

	reset() {
		for (const channel of this.channels) this.model.copy(this.silentChannel, channel);
	}

	/** @param {number} newChannelCount */
	resize(newChannelCount) {
		while (this.channels.length < newChannelCount) this.channels.push(this.model.create());
		this.channels.length = newChannelCount;
		this.channelCount = newChannelCount;
	}

	/** @param {YmfmRegisterState<Channel>} target */
	copyChannelsTo(target) {
		this.channels.forEach((channel, index) => this.model.copy(channel, target.channels[index]));
	}
}
