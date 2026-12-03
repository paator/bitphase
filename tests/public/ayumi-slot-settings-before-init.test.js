import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../public/ay/ayumi-constants.js', () => ({
	AYUMI_STRUCT_SIZE: 1,
	AYUMI_STRUCT_LEFT_OFFSET: 0,
	AYUMI_STRUCT_RIGHT_OFFSET: 0,
	AYUMI_STRUCT_CHANNEL_OUT_OFFSET: 0,
	getPanSettingsForLayout: () => [],
	DEFAULT_AYM_FREQUENCY: 1773400
}));

vi.mock('../../public/ay/ay-timer-effect-constants.js', () => ({
	TIMER_EFFECT_KIND_VOLUME: 1,
	TIMER_EFFECT_KIND_ENVELOPE_SHAPE: 2,
	TIMER_EFFECT_KIND_TONE: 3,
	TIMER_EFFECT_SLOT_SID: 0,
	TIMER_EFFECT_SLOT_SYNCBUZZER: 1,
	disableAllChannelTimerEffects: () => {}
}));

vi.mock('../../public/tracker/tracker-engine-transport.js', () => ({
	resetChipPlaybackOutput: () => {}
}));

vi.mock('../../public/ay/ay-audio-driver.js', () => ({ default: class AYAudioDriver {} }));
vi.mock('../../public/ay/ayumi-engine.js', () => ({ default: class AyumiEngine {} }));
vi.mock('../../public/tracker/tracker-pattern-processor.js', () => ({
	default: class TrackerPatternProcessor {}
}));

vi.mock('../../public/ay/ay8910-worklet-slot.js', () => {
	class Ay8910WorkletSlot {
		constructor(port) {
			this.port = port;
			this.state = {
				aymFrequency: null,
				isYM: 0,
				isST: 0,
				wasmModule: null,
				ayumiPtr: null,
				wasmBuffer: null,
				setAymFrequency(value) {
					this.aymFrequency = value;
				},
				setChipVariant() {},
				setStMixing() {},
				setIntFrequency() {},
				updateSamplesPerTick() {},
				setWasmModule() {}
			};
			this.registerState = { reset() {} };
			this.initialized = false;
		}
		_post() {}
		_isReadyForPlayback() {
			return this.initialized;
		}
		announceSlotReady() {
			this._post({ type: 'slot_ready' });
		}
		notePlaybackReady() {
			this.announceSlotReady();
		}
		reportInitFailure(error) {
			this._post({ type: 'slot_init_failed', error: String(error) });
		}
		dispatchPortMessages() {}
		_applyVirtualChannelResize() {}
		_applyRegisterStateToEngine() {}
	}
	return { Ay8910WorkletSlot };
});

describe('AyumiSlot settings before WASM init', () => {
	beforeEach(() => {
		globalThis.sampleRate = 44100;
	});

	it('keeps frequency updates without failing init when WASM is not ready yet', async () => {
		const { AyumiSlot } = await import('../../public/ay/ayumi-slot.js');
		const posts = [];
		const slot = new AyumiSlot({ postMessage: (message) => posts.push(message) }, 0, {});
		slot._post = (message) => posts.push(message);

		await slot.handleMessage({ type: 'update_ay_frequency', aymFrequency: 2000000 });
		await slot.handleMessage({ type: 'update_chip_variant', chipVariant: 'YM' });
		await slot.handleMessage({ type: 'update_st_mixing', stMixing: false });

		expect(slot.state.aymFrequency).toBe(2000000);
		expect(posts.some((message) => message.type === 'slot_init_failed')).toBe(false);
	});
});
