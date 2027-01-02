import type {
	ChipPlaybackDebugState,
	ChipPlaybackDebugUpdate
} from '../../chips/base/playback-debug';

export interface AudioUiHost {
	setPlaying(playing: boolean): void;
	clearWaveform(): void;
	setWaveformChannels(slotIndex: number, channels: Float32Array[]): void;
	setChannelLevels(slotIndex: number, levels: number[]): void;
	setChipPlaybackDebug(slotIndex: number, state: ChipPlaybackDebugState): void;
	updateChipPlaybackDebug(slotIndex: number, update: ChipPlaybackDebugUpdate): void;
	clearPlaybackDebug(): void;
	getAllMuteStates(): Map<number, boolean[]>;
}

export const silentAudioUiHost: AudioUiHost = {
	setPlaying() {},
	clearWaveform() {},
	setWaveformChannels() {},
	setChannelLevels() {},
	setChipPlaybackDebug() {},
	updateChipPlaybackDebug() {},
	clearPlaybackDebug() {},
	getAllMuteStates() {
		return new Map();
	}
};
