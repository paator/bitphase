import { describe, expect, it, vi } from 'vitest';
import { MixerWorkletBridge } from '@/lib/services/audio/mixer-worklet-bridge';

function createBridge() {
	return new MixerWorkletBridge({ audioSlotKind: 'test' });
}

describe('MixerWorkletBridge playback debug messages', () => {
	it('forwards full debug state with defaults for missing parts', () => {
		const bridge = createBridge();
		const callback = vi.fn();
		bridge.setChannelDebugCallback(callback);

		bridge.acceptWorkletPayload({
			type: 'channel_debug',
			chipIndex: 0,
			series: { tone: [440, null] }
		});

		expect(callback).toHaveBeenCalledWith({
			series: { tone: [440, null] },
			channelInstrumentIndex: [],
			registers: []
		});
	});

	it('forwards partial updates without transport fields', () => {
		const bridge = createBridge();
		const callback = vi.fn();
		bridge.setChannelDebugUpdateCallback(callback);

		bridge.acceptWorkletPayload({
			type: 'channel_debug_update',
			chipIndex: 1,
			series: { sweep: [0.5] },
			channelInstrumentIndex: [2]
		});

		expect(callback).toHaveBeenCalledWith({
			series: { sweep: [0.5] },
			channelInstrumentIndex: [2]
		});
	});

	it('ignores unknown message types', () => {
		const bridge = createBridge();
		const callback = vi.fn();
		bridge.setChannelDebugCallback(callback);

		bridge.acceptWorkletPayload({ type: 'channel_tone_hz', frequencies: [1] });
		bridge.acceptWorkletPayload(null);

		expect(callback).not.toHaveBeenCalled();
	});
});

describe('MixerWorkletBridge outgoing commands', () => {
	function attachedBridge() {
		const postMessage = vi.fn();
		const bridge = new MixerWorkletBridge<{ type: 'update_clock_rate'; clockRate: number }>({
			audioSlotKind: 'test-slot'
		});
		bridge.bindChipIndex(2);
		bridge.attachNode({ port: { postMessage } } as unknown as AudioWorkletNode);
		return { bridge, postMessage };
	}

	it('tags the init command with the chip slot kind', () => {
		const { bridge, postMessage } = attachedBridge();
		const wasmBuffer = new ArrayBuffer(4);

		bridge.postInitCommand({ type: 'init', wasmBuffer });

		expect(postMessage).toHaveBeenCalledWith({
			chipIndex: 2,
			slotKind: 'test-slot',
			type: 'init',
			wasmBuffer
		});
	});

	it('sends chip-specific commands alongside shared ones', () => {
		const { bridge, postMessage } = attachedBridge();

		bridge.sendCommand({ type: 'update_clock_rate', clockRate: 8_000_000 });
		bridge.sendCommand({ type: 'stop' });

		expect(postMessage.mock.calls.map(([message]) => message)).toEqual([
			{ chipIndex: 2, type: 'update_clock_rate', clockRate: 8_000_000 },
			{ chipIndex: 2, type: 'stop' }
		]);
	});
});
