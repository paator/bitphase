const WAVEFORM_FRAME_SIZE = 512;
const WAVEFORM_DISPLAY_LENGTH = 1536;

class WaveformStore {
	private channelDataByChip: Float32Array[][] = $state([]);
	private writeIndexByChip: number[] = $state([]);
	private channelLevelsByChip: number[][] = $state([]);
	private waveformRevision = 0;

	get revision(): number {
		return this.waveformRevision;
	}

	getChannels(chipIndex: number): Float32Array[] {
		const writeIndex = this.writeIndexByChip[chipIndex] ?? 0;
		return (this.channelDataByChip[chipIndex] ?? []).map((buffer) => {
			const ordered = new Float32Array(buffer.length);
			ordered.set(buffer.subarray(writeIndex));
			ordered.set(buffer.subarray(0, writeIndex), buffer.length - writeIndex);
			return ordered;
		});
	}

	setChannels(chipIndex: number, channels: Float32Array[]): void {
		this.waveformRevision++;
		while (this.channelDataByChip.length <= chipIndex) {
			this.channelDataByChip = [...this.channelDataByChip, []];
			this.writeIndexByChip = [...this.writeIndexByChip, 0];
		}
		const ringSize = WAVEFORM_DISPLAY_LENGTH;
		let writeIndex = this.writeIndexByChip[chipIndex] ?? 0;
		const existing = this.channelDataByChip[chipIndex];
		const newBuffers = channels.map((buf, ch) => {
			const ring =
				existing[ch]?.length === ringSize ? existing[ch] : new Float32Array(ringSize);
			for (let i = 0; i < buf.length; i++) {
				ring[(writeIndex + i) % ringSize] = buf[i];
			}
			return ring;
		});
		writeIndex = (writeIndex + WAVEFORM_FRAME_SIZE) % ringSize;
		this.channelDataByChip = this.channelDataByChip.slice();
		this.channelDataByChip[chipIndex] = newBuffers;
		this.writeIndexByChip = this.writeIndexByChip.slice();
		this.writeIndexByChip[chipIndex] = writeIndex;
	}

	setChannelLevels(chipIndex: number, levels: number[]): void {
		while (this.channelLevelsByChip.length <= chipIndex) {
			this.channelLevelsByChip = [...this.channelLevelsByChip, []];
		}
		this.channelLevelsByChip = this.channelLevelsByChip.slice();
		this.channelLevelsByChip[chipIndex] = levels.map((level) =>
			Math.min(1, Math.max(0, level))
		);
	}

	getChannelLevels(chipIndex: number): number[] {
		return this.channelLevelsByChip[chipIndex] ?? [];
	}

	clear(): void {
		this.waveformRevision++;
		this.channelDataByChip = [];
		this.writeIndexByChip = [];
		this.channelLevelsByChip = [];
	}
}

export const waveformStore = new WaveformStore();
