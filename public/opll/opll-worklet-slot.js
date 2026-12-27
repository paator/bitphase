import OpllState from './opll-state.js';
import OpllAudioDriver from './opll-audio-driver.js';
import OpllVirtualChannelMixer from './opll-virtual-channel-mixer.js';
import OpllRegisterState from './opll-register-state.js';
import { OpllSoundEngine } from './opll-engine.js';
import { OpllVoiceMonitor } from './opll-voice-monitor.js';
import { opllChipFrequency } from './opll-pitch.js';
import { opllWasmImports } from './opll-wasm-imports.js';
import {
	OPLL_DRUM_MODE_CHANNEL_COUNT,
	OPLL_FM_CHANNEL_COUNT,
	OPLL_LEVEL_MAX,
	OPLL_VOICE_COUNT
} from './opll-constants.js';
import TrackerPatternProcessor from '../tracker/tracker-pattern-processor.js';
import { TrackerWorkletSlot } from '../tracker/tracker-worklet-slot.js';

const MONITOR_POST_INTERVAL = 6;

export class OpllWorkletSlot extends TrackerWorkletSlot {
	constructor(port, chipIndex, sharedTimeline) {
		super(port, chipIndex);
		this.state = new OpllState(sharedTimeline);
		this.registerState = new OpllRegisterState();
		this.virtualChannelMixer = new OpllVirtualChannelMixer();
		this.virtualChannelMixer.configure({}, OPLL_FM_CHANNEL_COUNT, {});
		this.virtualChannelConfig = '';
		this.engine = null;
		this.monitor = new OpllVoiceMonitor(OPLL_VOICE_COUNT);
		this.monitorBlocks = 0;
	}

	get drumMode() {
		return this.virtualChannelMixer.hwChannelCount === OPLL_DRUM_MODE_CHANNEL_COUNT;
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
		channel.attenuation = OPLL_LEVEL_MAX;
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
			const { instance } = await WebAssembly.instantiate(wasmBuffer, opllWasmImports());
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
		this.engine = new OpllSoundEngine(this.state.wasmModule, {
			clockRate: this.state.clockRate,
			sampleRate
		});
		this.audioDriver = new OpllAudioDriver();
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

	/** The channel count also tells the mode: drum mode has five drum channels after six FM ones */
	handleSetVirtualChannelConfig({ virtualChannelMap, hwChannelCount, virtualChannelRoles }) {
		const map = virtualChannelMap || {};
		const count = hwChannelCount || OPLL_FM_CHANNEL_COUNT;
		const config = JSON.stringify([map, count]);
		if (config === this.virtualChannelConfig) return;
		this.virtualChannelConfig = config;
		this.virtualChannelMixer.configure(map, count, virtualChannelRoles || {});
		this._applyChannelLayout();
		this._silencePlaybackOutput();
	}

	_applyChannelLayout() {
		const mixer = this.virtualChannelMixer;
		const channelCount = mixer.getTotalVirtualChannelCount();
		this.state.resizeChannels(channelCount);
		this.registerState.resize(channelCount);
		this.engine?.setDrumMode(this.drumMode);
		this.audioDriver?.setDrumMode(this.drumMode);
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
		mixer.getMergedVirtualChannelIndices(registerState).forEach((logical, hardware) => {
			if (logical >= 0) levels[logical] = peaks[hardware];
		});
		return levels;
	}

	_collectToneHz() {
		return this.registerState.channels.map((channel) =>
			channel.key
				? opllChipFrequency(channel.fnum, channel.block, this.state.clockRate)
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
