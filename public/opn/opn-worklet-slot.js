import OpnState from './opn-state.js';
import OpnAudioDriver from './opn-audio-driver.js';
import OpnVirtualChannelMixer from './opn-virtual-channel-mixer.js';
import OpnRegisterState from './opn-register-state.js';
import { OpnSoundEngine } from './opn-engine.js';
import { OPN_PITCH } from './opn-pitch.js';
import { OPN_FM_CHANNEL_COUNT, OPN_LEVEL_MAX } from './opn-constants.js';
import { YmfmWorkletSlot } from '../ymfm/ymfm-worklet-slot.js';

export class OpnWorkletSlot extends YmfmWorkletSlot {
	constructor(port, chipIndex, sharedTimeline) {
		super(port, chipIndex, {
			channelCount: OPN_FM_CHANNEL_COUNT,
			voiceCount: OPN_FM_CHANNEL_COUNT,
			levelMax: OPN_LEVEL_MAX,
			pitch: OPN_PITCH,
			state: new OpnState(sharedTimeline),
			registerState: new OpnRegisterState(),
			virtualChannelMixer: new OpnVirtualChannelMixer(),
			createEngine: (wasmModule, options) => new OpnSoundEngine(wasmModule, options),
			createAudioDriver: () => new OpnAudioDriver()
		});
	}
}
