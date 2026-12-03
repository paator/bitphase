import {
	EMPTY_CHIP_PLAYBACK_DEBUG,
	type ChipPlaybackDebugState,
	type ChipPlaybackDebugUpdate
} from '../chips/base/playback-debug';

class PlaybackToneDebugStore {
	private debugByChip: ChipPlaybackDebugState[] = $state([]);

	get allChipPlaybackDebug(): ChipPlaybackDebugState[] {
		return this.debugByChip;
	}

	setChipPlaybackDebug(chipIndex: number, state: ChipPlaybackDebugState): void {
		const next = this.paddedTo(chipIndex);
		next[chipIndex] = state;
		this.debugByChip = next;
	}

	updateChipPlaybackDebug(chipIndex: number, update: ChipPlaybackDebugUpdate): void {
		const next = this.paddedTo(chipIndex);
		const current = next[chipIndex]!;
		next[chipIndex] = {
			series: update.series ? { ...current.series, ...update.series } : current.series,
			channelInstrumentIndex: update.channelInstrumentIndex ?? current.channelInstrumentIndex,
			registers: update.registers ?? current.registers
		};
		this.debugByChip = next;
	}

	clear(): void {
		this.debugByChip = [];
	}

	private paddedTo(chipIndex: number): ChipPlaybackDebugState[] {
		const next = this.debugByChip.slice();
		while (next.length <= chipIndex) {
			next.push(EMPTY_CHIP_PLAYBACK_DEBUG);
		}
		return next;
	}
}

export const playbackToneDebugStore = new PlaybackToneDebugStore();
