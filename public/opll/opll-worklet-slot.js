import OpllState from './opll-state.js';
import OpllAudioDriver from './opll-audio-driver.js';
import OpllVirtualChannelMixer from './opll-virtual-channel-mixer.js';
import OpllRegisterState from './opll-register-state.js';
import { OpllSoundEngine } from './opll-engine.js';
import { OPLL_PITCH } from './opll-pitch.js';
import {
	OPLL_DRUM_MODE_CHANNEL_COUNT,
	OPLL_FM_CHANNEL_COUNT,
	OPLL_LEVEL_MAX,
	OPLL_VOICE_COUNT
} from './opll-constants.js';
import { YmfmWorkletSlot } from '../ymfm/ymfm-worklet-slot.js';

export class OpllWorkletSlot extends YmfmWorkletSlot {
	constructor(port, chipIndex, sharedTimeline) {
		super(port, chipIndex, {
			channelCount: OPLL_FM_CHANNEL_COUNT,
			voiceCount: OPLL_VOICE_COUNT,
			levelMax: OPLL_LEVEL_MAX,
			pitch: OPLL_PITCH,
			state: new OpllState(sharedTimeline),
			registerState: new OpllRegisterState(),
			virtualChannelMixer: new OpllVirtualChannelMixer(),
			createEngine: (wasmModule, options) => new OpllSoundEngine(wasmModule, options),
			createAudioDriver: () => new OpllAudioDriver()
		});
	}

	get drumMode() {
		return this.virtualChannelMixer.hwChannelCount === OPLL_DRUM_MODE_CHANNEL_COUNT;
	}

	_applyChannelLayout() {
		super._applyChannelLayout();
		this.engine?.setDrumMode(this.drumMode);
		this.audioDriver?.setDrumMode(this.drumMode);
	}
}
