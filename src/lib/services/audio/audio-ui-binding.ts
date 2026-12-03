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
	prepareWaveformLayout(channelCounts) {
		waveformStore.prepareLayout(channelCounts);
	},
	setWaveformChannels(chipIndex, channels) {
		waveformStore.setChannels(chipIndex, channels);
	},
	setChannelLevels(chipIndex, levels) {
		waveformStore.setChannelLevels(chipIndex, levels);
	},
	setChipPlaybackDebug(chipIndex, state) {
		playbackToneDebugStore.setChipPlaybackDebug(chipIndex, state);
	},
	updateChipPlaybackDebug(chipIndex, update) {
		playbackToneDebugStore.updateChipPlaybackDebug(chipIndex, update);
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
