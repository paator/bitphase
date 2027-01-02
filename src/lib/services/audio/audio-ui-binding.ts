import { channelMuteStore } from '../../stores/channel-mute.svelte';
import { playbackStore } from '../../stores/playback.svelte';
import { playbackToneDebugStore } from '../../stores/playback-tone-debug.svelte';
import { waveformStore } from '../../stores/waveform.svelte';
import type { AudioService } from './audio-service';
import type { AudioUiHost } from './audio-ui-host';

const storeHost: AudioUiHost = {
	setPlaying(playing) {
		playbackStore.isPlaying = playing;
	},
	clearWaveform() {
		waveformStore.clear();
	},
	setWaveformChannels(slotIndex, channels) {
		waveformStore.setChannels(slotIndex, channels);
	},
	setChannelLevels(slotIndex, levels) {
		waveformStore.setChannelLevels(slotIndex, levels);
	},
	setChipPlaybackDebug(slotIndex, state) {
		playbackToneDebugStore.setChipPlaybackDebug(slotIndex, state);
	},
	updateChipPlaybackDebug(slotIndex, update) {
		playbackToneDebugStore.updateChipPlaybackDebug(slotIndex, update);
	},
	clearPlaybackDebug() {
		playbackToneDebugStore.clear();
	},
	getAllMuteStates() {
		return channelMuteStore.getAllMuteStates();
	}
};

export function bindAudioUi(service: AudioService): AudioService {
	service.attachUi(storeHost);
	return service;
}
