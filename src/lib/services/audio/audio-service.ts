import type { ChipProcessor } from '../../chips/base/processor';
import type { Instrument } from '../../models/song';
import type { Chip } from '../../chips/types';
import type { Table } from '../../models/project';
import { ChipSettingsRegistry } from './chip-settings';
import type { PlaybackCarryState } from './play-from-position';
import { silentAudioUiHost, type AudioUiHost } from './audio-ui-host';
import { filterInstrumentsForChip } from '../instrument/instrument-filter';
import { itemsForSong } from '../../utils/song-bank';
import { withWasmCacheKey } from '../../chips/base/resource-loader';

const BITPHASE_AUDIO_PROCESSOR = 'bitphase-audio-processor';
const BITPHASE_AUDIO_MODULE = 'audio/bitphase-audio-processor.js';

export interface PlayFromRowOptions {
	carry?: PlaybackCarryState | null;
	getCarryForChip?: (chipIndex: number) => PlaybackCarryState | null;
	getPositionForChip?: (chipIndex: number) => { row: number; orderIndex: number };
	loopTicks?: number;
}

/**
 * iPhones mute web audio with the ring switch unless the page says that it plays media. Call it
 * before the audio starts, because a change while it runs makes iOS set up its output again.
 */
function playThroughSilentSwitch(): void {
	const { audioSession } = navigator as Navigator & { audioSession?: { type: string } };
	if (audioSession) audioSession.type = 'playback';
}

export class AudioService {
	private _audioContext: AudioContext | null = new AudioContext();
	private _isPlaying = false;
	private _previewChipIndices = new Set<number>();
	public chipSettings = new ChipSettingsRegistry();
	private _masterGainNode: GainNode | null = null;
	private _playPatternRestoreOrder: number[] | null = null;
	private _playPatternRestoreLoopPointId = 0;
	private _playPatternId: number | null = null;
	private _mixerNode: AudioWorkletNode | null = null;
	private readonly _wasmByUrl = new Map<string, ArrayBuffer>();
	private _processorRevision = 0;
	private _audioQueue: Promise<void> = Promise.resolve();
	private _initWaiters = new Map<
		number,
		{ resolve: () => void; reject: (error: unknown) => void }
	>();

	chipProcessors: ChipProcessor[] = [];
	private ui: AudioUiHost = silentAudioUiHost;
	private readonly resumeAudioContext = () => {
		const context = this._audioContext;
		if (!context || context.state === 'running' || context.state === 'closed') return;
		playThroughSilentSwitch();
		context.resume().catch(() => undefined);
	};
	private readonly resumeOnReturn = () => {
		if (!document.hidden && this._isPlaying) this.resumeAudioContext();
	};
	private readonly resumeEvents = [
		'keydown',
		'mousedown',
		'touchstart',
		'touchend',
		'click'
	] as const;

	attachUi(host: AudioUiHost): void {
		this.ui = host;
	}

	constructor() {
		if (this._audioContext) {
			this._masterGainNode = this._audioContext.createGain();
			this._masterGainNode.connect(this._audioContext.destination);
			this._masterGainNode.gain.value = 1.0;
			this._loadAudioModule(this._audioContext).catch(() => undefined);

			if (typeof document !== 'undefined') {
				for (const eventName of this.resumeEvents) {
					document.addEventListener(eventName, this.resumeAudioContext);
				}
				document.addEventListener('visibilitychange', this.resumeOnReturn);
			}
		}
	}

	private _dispatchWorkletFromMixer(event: MessageEvent): void {
		const data = event.data as { chipIndex?: number; type?: string };
		if (data?.type === 'slot_ready' && typeof data.chipIndex === 'number') {
			this._initWaiters.get(data.chipIndex)?.resolve();
			return;
		}
		if (data?.type === 'slot_init_failed') {
			const waiter =
				typeof data.chipIndex === 'number'
					? this._initWaiters.get(data.chipIndex)
					: undefined;
			if (waiter) {
				waiter.reject(new Error('Audio slot failed to initialize'));
			}
			return;
		}
		if (data?.type === 'song_end') {
			this.stop();
			return;
		}
		const chipIndex = data.chipIndex;
		if (
			typeof chipIndex !== 'number' ||
			chipIndex < 0 ||
			chipIndex >= this.chipProcessors.length
		) {
			return;
		}
		const proc = this.chipProcessors[chipIndex];
		proc.acceptWorkletPayload(event.data);
	}

	private enqueueAudio<T>(task: () => Promise<T>): Promise<T> {
		const run = this._audioQueue.then(task, task);
		this._audioQueue = run.then(
			() => undefined,
			() => undefined
		);
		return run;
	}

	private _rejectSlotInits(error: Error): void {
		for (const waiter of [...this._initWaiters.values()]) {
			waiter.reject(error);
		}
	}

	private _awaitSlotInit(chipIndex: number): Promise<void> {
		this._initWaiters.get(chipIndex)?.reject(new Error('Audio slot initialization restarted'));
		return new Promise((resolve, reject) => {
			const timeout = setTimeout(() => {
				if (!this._initWaiters.has(chipIndex)) return;
				this._initWaiters.delete(chipIndex);
				reject(new Error('Audio slot initialization timed out'));
			}, 15_000);
			this._initWaiters.set(chipIndex, {
				resolve: () => {
					clearTimeout(timeout);
					this._initWaiters.delete(chipIndex);
					resolve();
				},
				reject: (error: unknown) => {
					clearTimeout(timeout);
					this._initWaiters.delete(chipIndex);
					reject(error);
				}
			});
		});
	}

	private async _dropProcessor(processor: ChipProcessor): Promise<void> {
		processor.unsubscribeFromSettings();
		if (!this.chipProcessors.includes(processor)) return;
		this._processorRevision++;
		this._rejectSlotInits(new Error('Audio slot was removed'));
		this.chipProcessors = this.chipProcessors.filter((item) => item !== processor);
		await this._rebuildMixerAfterChipListChange();
	}

	private async _loadWasm(url: string): Promise<ArrayBuffer> {
		const requestUrl = withWasmCacheKey(url);
		let buf = this._wasmByUrl.get(requestUrl);
		if (!buf) {
			const res = await fetch(import.meta.env.BASE_URL + requestUrl);
			if (!res.ok) {
				throw new Error(`Failed to load WASM ${requestUrl}: ${res.status}`);
			}
			buf = await res.arrayBuffer();
			this._wasmByUrl.set(requestUrl, buf);
		}
		return buf.slice(0);
	}

	private _loadAudioModule(context: AudioContext): Promise<void> {
		return context.audioWorklet.addModule(import.meta.env.BASE_URL + BITPHASE_AUDIO_MODULE);
	}

	private async _ensureMixerNode(isCurrent: () => boolean): Promise<AudioWorkletNode | null> {
		if (this._mixerNode) return this._mixerNode;
		const context = this._audioContext;
		if (!context) return null;

		await this._loadAudioModule(context);
		if (!isCurrent() || !this._audioContext || !this._masterGainNode) return null;
		if (this._mixerNode) return this._mixerNode;

		const mixerNode = new AudioWorkletNode(this._audioContext, BITPHASE_AUDIO_PROCESSOR, {
			outputChannelCount: [2]
		});
		mixerNode.connect(this._masterGainNode);
		mixerNode.port.onmessage = (e) => this._dispatchWorkletFromMixer(e);
		this._mixerNode = mixerNode;
		return mixerNode;
	}

	private async _rebuildMixerAfterChipListChange(): Promise<void> {
		if (!this._audioContext || !this._masterGainNode) return;

		const revision = this._processorRevision;
		this._mixerNode?.port.postMessage({ type: 'dispose_mixer' });
		this._mixerNode?.disconnect();
		this._mixerNode = null;

		if (this.chipProcessors.length === 0) return;

		const mixerNode = await this._ensureMixerNode(() => revision === this._processorRevision);
		if (!mixerNode) return;

		for (let i = 0; i < this.chipProcessors.length; i++) {
			const processor = this.chipProcessors[i]!;
			processor.unsubscribeFromSettings();
			processor.bindChipIndex(i);
			const wasmBuffer = await this._loadWasm(processor.chip.wasmUrl);
			if (revision !== this._processorRevision || !this._mixerNode) return;
			const ready = this._awaitSlotInit(i);
			processor.initialize(wasmBuffer, this._mixerNode);
			await ready;
			if (revision !== this._processorRevision || !this._mixerNode) return;
			processor.subscribeToSettings(this.chipSettings.forChip(processor.chip.type));
			this.chipSettings.forChip(processor.chip.type).renotifyAll();
		}
	}

	async addChipProcessor(chip: Chip): Promise<void> {
		return this.enqueueAudio(() => this._addChipProcessor(chip));
	}

	private async _addChipProcessor(chip: Chip): Promise<void> {
		if (!this._audioContext) {
			throw new Error('Audio context not initialized');
		}

		const revision = this._processorRevision;
		const processor = chip.processorMap(chip);
		let committed = false;
		try {
			const wasmBuffer = await this._loadWasm(chip.wasmUrl);
			if (revision !== this._processorRevision) return;
			const mixerNode = await this._ensureMixerNode(
				() => revision === this._processorRevision
			);
			if (!mixerNode || revision !== this._processorRevision) return;

			const chipIndex = this.chipProcessors.length;
			this.chipProcessors.push(processor);
			committed = true;
			processor.bindChipIndex(chipIndex);
			const ready = this._awaitSlotInit(chipIndex);
			processor.initialize(wasmBuffer, mixerNode);
			await ready;
			if (revision !== this._processorRevision || !this.chipProcessors.includes(processor)) {
				throw new Error('Audio slot setup was interrupted');
			}

			processor.subscribeToSettings(this.chipSettings.forChip(chip.type));
			const monitoredChipIndex = (): number => {
				const idx = this.chipProcessors.indexOf(processor);
				return idx >= 0 && (this._isPlaying || this._previewChipIndices.has(idx))
					? idx
					: -1;
			};
			processor.setWaveformCallback((channels) => {
				const idx = monitoredChipIndex();
				if (idx >= 0) this.ui.setWaveformChannels(idx, channels);
			});
			processor.setChannelLevelsCallback((levels) => {
				const idx = monitoredChipIndex();
				if (idx >= 0) this.ui.setChannelLevels(idx, levels);
			});
			processor.setChannelDebugCallback((state) => {
				const idx = monitoredChipIndex();
				if (idx >= 0) this.ui.setChipPlaybackDebug(idx, state);
			});
			processor.setChannelDebugUpdateCallback((update) => {
				const idx = monitoredChipIndex();
				if (idx >= 0) this.ui.updateChipPlaybackDebug(idx, update);
			});
			this.chipSettings.forChip(chip.type).renotifyAll();
		} catch (error) {
			if (committed && this.chipProcessors.includes(processor)) {
				await this._dropProcessor(processor);
			}
			if (!committed && revision !== this._processorRevision) return;
			throw error;
		}
	}

	setPreviewActiveForChips(indices: number | number[] | null): void {
		if (indices === null) {
			this._previewChipIndices.clear();
			if (!this._isPlaying) {
				this.ui.clearWaveform();
			}
			return;
		}
		const arr = Array.isArray(indices) ? indices : [indices];
		if (!this._isPlaying) {
			const layout = this.chipProcessors.map((p) => p.chip.schema.channelLabels.length);
			this.ui.prepareWaveformLayout(layout);
		}
		this._previewChipIndices = new Set(arr);
	}

	play(initialSpeeds?: number[]) {
		if (this._isPlaying) return;

		this.resumeAudioContext();
		this._isPlaying = true;
		this.ui.setPlaying(true);
		this._previewChipIndices.clear();

		this.applyMuteStateToAllChips();

		this.chipProcessors.forEach((chipProcessor, index) => {
			const initialSpeed = initialSpeeds?.[index];
			chipProcessor.play(initialSpeed);
		});
	}

	playFromRow(
		row: number,
		patternOrderIndex?: number,
		getSpeedForChip?: (chipIndex: number) => number | null,
		options?: PlayFromRowOptions
	) {
		if (this._isPlaying) return;

		this.resumeAudioContext();
		this._isPlaying = true;
		this.ui.setPlaying(true);
		this._previewChipIndices.clear();

		this.applyMuteStateToAllChips();

		const getCarryForChip = options?.getCarryForChip;

		this.chipProcessors.forEach((chipProcessor, index) => {
			const speed = getSpeedForChip ? (getSpeedForChip(index) ?? null) : null;
			const chipCarry = getCarryForChip?.(index) ?? options?.carry ?? null;
			const position = options?.getPositionForChip?.(index);
			chipProcessor.playFromRow(
				position?.row ?? row,
				position?.orderIndex ?? patternOrderIndex,
				speed ?? undefined,
				chipCarry,
				options?.loopTicks
			);
		});
	}

	stop() {
		if (!this._isPlaying) {
			this.ui.setPlaying(false);
			return;
		}

		this._isPlaying = false;
		this.ui.setPlaying(false);
		this._previewChipIndices.clear();

		this.ui.clearWaveform();

		this.chipProcessors.forEach((chipProcessor) => {
			chipProcessor.stop();
		});

		if (this._playPatternRestoreOrder) {
			this.updateOrder(this._playPatternRestoreOrder, this._playPatternRestoreLoopPointId);
			this._playPatternRestoreOrder = null;
			this._playPatternRestoreLoopPointId = 0;
			this._playPatternId = null;
		}
	}

	updateOrder(order: number[], loopPointId: number) {
		this.chipProcessors.forEach((chipProcessor) => {
			chipProcessor.updateOrder(order, loopPointId, false);
		});
	}

	setPlayPatternRestoreOrder(order: number[], patternId: number, loopPointId: number) {
		this._playPatternRestoreOrder = order;
		this._playPatternRestoreLoopPointId = loopPointId;
		this._playPatternId = patternId;
	}

	getPlayPatternId(): number | null {
		return this._playPatternId;
	}

	updateTables(tables: Table[]) {
		this.chipProcessors.forEach((chipProcessor, songIndex) => {
			chipProcessor.sendInitTables(itemsForSong(tables, songIndex));
		});
	}

	updateInstruments(instruments: Instrument[]) {
		this.chipProcessors.forEach((chipProcessor, songIndex) => {
			chipProcessor.sendInitInstruments(
				filterInstrumentsForChip(instruments, chipProcessor.chip.type, songIndex)
			);
		});
	}

	removeChipProcessor(index: number): void {
		if (index < 0 || index >= this.chipProcessors.length) return;
		if (this._isPlaying) {
			this.stop();
		}
		this.chipProcessors[index]!.unsubscribeFromSettings();
		this._processorRevision++;
		this._rejectSlotInits(new Error('Audio slot was removed'));
		this.chipProcessors = this.chipProcessors.filter((_, i) => i !== index);
		this.ui.clearPlaybackDebug();
		void this.enqueueAudio(() => this._rebuildMixerAfterChipListChange());
	}

	clearChipProcessors() {
		if (this._isPlaying) {
			this.stop();
		}
		this.releaseMixer();
		this._processorRevision++;
		this._rejectSlotInits(new Error('Audio setup was reset'));
		this.chipProcessors.forEach((processor) => processor.unsubscribeFromSettings());
		this.chipProcessors = [];
		this.ui.clearPlaybackDebug();
	}

	async dispose() {
		if (typeof document !== 'undefined') {
			for (const eventName of this.resumeEvents) {
				document.removeEventListener(eventName, this.resumeAudioContext);
			}
			document.removeEventListener('visibilitychange', this.resumeOnReturn);
		}
		if (this._isPlaying) {
			this.stop();
		}
		this._processorRevision++;
		this._rejectSlotInits(new Error('Audio setup was reset'));
		this.chipProcessors.forEach((processor) => processor.unsubscribeFromSettings());
		this.releaseMixer();

		if (this._audioContext) {
			await this._audioContext.close();
			this._audioContext = null;
		}

		this.chipProcessors = [];
		this.ui.clearPlaybackDebug();
	}

	private releaseMixer(): void {
		this._mixerNode?.port.postMessage({ type: 'dispose_mixer' });
		this._mixerNode?.disconnect();
		this._mixerNode = null;
	}

	get playing() {
		return this._isPlaying;
	}

	setVolume(volume: number) {
		if (this._masterGainNode) {
			this._masterGainNode.gain.value = Math.max(0, Math.min(1, volume / 100));
		}
	}

	private applyMuteStateToAllChips(): void {
		const allMuteStates = this.ui.getAllMuteStates();

		this.chipProcessors.forEach((chipProcessor, chipIndex) => {
			const chipMutes = allMuteStates.get(chipIndex);
			if (chipMutes) {
				chipMutes.forEach((isMuted, channelIndex) => {
					chipProcessor.setChannelMute(channelIndex, isMuted);
				});
			}
		});
	}
}
