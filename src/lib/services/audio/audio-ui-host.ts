import type {
	ChipPlaybackDebugState,
	ChipPlaybackDebugUpdate
} from '../../chips/base/playback-debug';

export interface AudioUiHost {
	setPlaying(playing: boolean): void;
	clearWaveform(): void;
	prepareWaveformLayout(channelCounts: number[]): void;
	setWaveformChannels(chipIndex: number, channels: Float32Array[]): void;
	setChannelLevels(chipIndex: number, levels: number[]): void;
	setChipPlaybackDebug(chipIndex: number, state: ChipPlaybackDebugState): void;
	updateChipPlaybackDebug(chipIndex: number, update: ChipPlaybackDebugUpdate): void;
	clearPlaybackDebug(): void;
	getAllMuteStates(): Map<number, boolean[]>;
}

export const silentAudioUiHost: AudioUiHost = {
	setPlaying() {},
	clearWaveform() {},
	prepareWaveformLayout() {},
	setWaveformChannels() {},
	setChannelLevels() {},
	setChipPlaybackDebug() {},
	updateChipPlaybackDebug() {},
	clearPlaybackDebug() {},
	getAllMuteStates() {
		return new Map();
	}
};
