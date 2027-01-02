import { YmfmVoiceMonitor } from './ymfm-voice-monitor.js';
import { ymfmWasmImports } from './ymfm-wasm-imports.js';
import TrackerPatternProcessor from '../tracker/tracker-pattern-processor.js';
import { TrackerWorkletSlot } from '../tracker/tracker-worklet-slot.js';

const MONITOR_POST_INTERVAL = 6;

/**
 * @typedef {{
 *   channelCount: number,
 *   voiceCount: number,
 *   levelMax: number,
 *   pitch: import('./fm-pitch.js').FmPitch,
 *   state: any,
 *   registerState: any,
 *   virtualChannelMixer: any,
 *   createEngine: (wasmModule: any, options: { clockRate: number, sampleRate: number, outputLevel: number }) => any,
 *   createAudioDriver: () => any
 * }} YmfmSlotChip
 */

export class YmfmWorkletSlot extends TrackerWorkletSlot {
	/**
	 * @param {any} port
	 * @param {number} chipIndex
	 * @param {YmfmSlotChip} chip
	 */
	constructor(port, chipIndex, chip) {
		super(port, chipIndex);
		this.chip = chip;
		this.state = chip.state;
		this.registerState = chip.registerState;
		this.virtualChannelMixer = chip.virtualChannelMixer;
		this.virtualChannelMixer.configure({}, chip.channelCount, {});
		this.virtualChannelConfig = '';
		this.engine = null;
		this.outputLevel = 1;
		this.monitor = new YmfmVoiceMonitor(chip.voiceCount);
		this.monitorBlocks = 0;
	}

	_slotState() {
		return this.state;
	}

	_isReadyForPlayback() {
		return this.initialized;
	}

	_chipEngineReady() {
		return Boolean(this._playbackWorkersReady() && this.engine);
	}

	_applyPlaybackSpeed(speed) {
		if (speed > 0) this.state.publishPlaybackSpeed(speed);
	}

	_silencePlaybackOutput() {
		this.registerState.reset();
		this.engine?.reset();
		this.monitor.reset();
		this.monitorBlocks = 0;
	}

	_prepareOutputForPlay() {
		this._silencePlaybackOutput();
	}

	_onTransportStop() {
		this._silencePlaybackOutput();
	}

	_applyRegisterStateToEngine() {
		this.engine?.apply(this.virtualChannelMixer.resolve(this.registerState, this.state));
	}

	_dispatchChipPortMessage(type, data) {
		if (type !== 'set_virtual_channel_config') return false;
		this.handleSetVirtualChannelConfig(data);
		return true;
	}

	_resetEnginesForPreview() {
		this.engine?.reset();
	}

	_silencePreviewChannel(channelIndex) {
		const channel = this.registerState.channels[channelIndex];
		if (!channel) return;
		channel.key = false;
		channel.attenuation = this.chip.levelMax;
	}

	async handleMessage(payload) {
		if (payload == null || typeof payload !== 'object') return;
		const { type, ...data } = payload;
		if (type === undefined) return;
		switch (type) {
			case 'init':
				await this.handleInit(data);
				break;
			case 'update_clock_rate':
				this.handleUpdateClockRate(data);
				break;
			case 'update_output_level':
				this.handleUpdateOutputLevel(data);
				break;
			case 'update_int_frequency':
				this.state.setIntFrequency(data.intFrequency, sampleRate);
				break;
			default:
				this.dispatchPortMessages(type, data);
		}
	}

	async handleInit({ wasmBuffer }) {
		if (!wasmBuffer) {
			this.reportInitFailure(new Error('Missing WASM buffer'));
			return;
		}
		if (this._isReadyForPlayback()) {
			this.engine?.setSampleRate(sampleRate);
			this.announceSlotReady();
			return;
		}
		try {
			const { instance } = await WebAssembly.instantiate(wasmBuffer, ymfmWasmImports());
			this.state.wasmModule = instance.exports;
			this.state.updateSamplesPerTick(sampleRate);
			this.ensurePlaybackWorkers();
			this.initialized = true;
			this._applyRegisterStateToEngine();
			this.notePlaybackReady();
		} catch (error) {
			this.reportInitFailure(error);
		}
	}

	ensurePlaybackWorkers() {
		if (this._chipEngineReady() || !this.state.wasmModule) return;
		this.engine = this.chip.createEngine(this.state.wasmModule, {
			clockRate: this.state.clockRate,
			sampleRate,
			outputLevel: this.outputLevel
		});
		this.audioDriver = this.chip.createAudioDriver();
		this.patternProcessor = new TrackerPatternProcessor(
			this.state,
			this.audioDriver,
			this.port
		);
		this._applyChannelLayout();
	}

	handleUpdateClockRate({ clockRate }) {
		this.state.setClockRate(clockRate);
		this.engine?.setClockRate(this.state.clockRate);
	}

	handleUpdateOutputLevel({ level }) {
		this.outputLevel = level;
		this.engine?.setOutputLevel(level);
	}

	handleSetVirtualChannelConfig({ virtualChannelMap, hwChannelCount, virtualChannelRoles }) {
		const map = virtualChannelMap || {};
		const count = hwChannelCount || this.chip.channelCount;
		const roles = virtualChannelRoles || {};
		const config = JSON.stringify([map, count, roles]);
		if (config === this.virtualChannelConfig) return;
		this.virtualChannelConfig = config;
		this.virtualChannelMixer.configure(map, count, roles);
		this._applyChannelLayout();
		this._silencePlaybackOutput();
	}

	_applyChannelLayout() {
		const mixer = this.virtualChannelMixer;
		const channelCount = mixer.getTotalVirtualChannelCount();
		this.state.resizeChannels(channelCount);
		this.registerState.resize(channelCount);
		this.audioDriver?.setVirtualChannelMode(
			mixer.hasVirtualChannels() ? (index) => mixer.getHardwareChannelIndex(index) : null
		);
	}

	handleSetChannelMute({ channelIndex, muted }) {
		if (channelIndex < 0 || channelIndex >= this.registerState.channelCount) return;
		this.state.channelMuted[channelIndex] = muted;
		if (!muted) return;
		this._silencePreviewChannel(channelIndex);
		this._applyRegisterStateToEngine();
	}

	enforceMuteState() {
		for (let channel = 0; channel < this.registerState.channelCount; channel++) {
			if (this.state.channelMuted[channel]) this._silencePreviewChannel(channel);
		}
	}

	canRender() {
		return this._isReadyForPlayback();
	}

	accumulateStereoOutput(_sampleIndex, mix) {
		if (!this.engine) return;
		const sample = this.engine.generate();
		mix.l += sample;
		mix.r += sample;
		this.monitor.write(this.engine.voices);
	}

	_collectChannelLevels() {
		const peaks = this.monitor.takePeaks();
		const { registerState, virtualChannelMixer: mixer } = this;
		if (!mixer.hasVirtualChannels()) return peaks.slice(0, registerState.channelCount);
		const levels = new Array(registerState.channelCount).fill(0);
		mixer.getContributingVirtualChannelIndices(registerState).forEach((channels, hardware) => {
			for (const channel of channels) levels[channel] = peaks[hardware];
		});
		return levels;
	}

	_collectToneHz() {
		return this.registerState.channels.map((channel) =>
			channel.key
				? this.chip.pitch.frequency(channel.fnum, channel.block, this.state.clockRate)
				: null
		);
	}

	finishAudioBlock(numSamples) {
		if (this.paused && !this.isPreviewActive()) {
			this.finishAudioBlockFlushTransport(numSamples, this.paused);
			return;
		}
		this.monitorBlocks++;
		if (this.monitorBlocks >= MONITOR_POST_INTERVAL) {
			this.monitorBlocks = 0;
			const channels = this.monitor.snapshot(this.virtualChannelMixer.hwChannelCount);
			this._post({ type: 'channel_waveform', channels });
			this._post({ type: 'channel_levels', levels: this._collectChannelLevels() });
			this._post({
				type: 'channel_debug',
				series: { tone: this._collectToneHz() },
				registers: this.engine?.getRegisters() ?? []
			});
		}
		this.finishAudioBlockFlushTransport(numSamples, this.paused);
	}
}
