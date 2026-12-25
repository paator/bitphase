import { expect, it, vi } from 'vitest';
import { AyumiSlot } from '../../public/ay/ayumi-slot.js';
import {
	AYUMI_STRUCT_SIZE,
	AYUMI_STRUCT_LEFT_OFFSET,
	AYUMI_STRUCT_RIGHT_OFFSET,
	AYUMI_STRUCT_CHANNEL_OUT_OFFSET
} from '../../public/ay/ayumi-constants.js';

it('reads fresh AY samples through reused views after memory growth and chip relocation', () => {
	const slot = new AyumiSlot({ postMessage() {} }, 0);
	const memory = new WebAssembly.Memory({ initial: 1 });
	slot.state.wasmModule = { memory };
	slot.ayumiEngine = { process() {}, removeDC() {} };
	const capture = vi.spyOn(slot, '_writeWaveformSamples').mockImplementation(() => {});
	function render(ptr, value) {
		slot.state.ayumiPtr = ptr;
		const samples = new Float64Array(memory.buffer, ptr);
		samples[AYUMI_STRUCT_LEFT_OFFSET / 8] = value;
		samples[AYUMI_STRUCT_RIGHT_OFFSET / 8] = -value;
		samples[AYUMI_STRUCT_CHANNEL_OUT_OFFSET / 8] = value / 2;
		const mix = { l: 0, r: 0 };
		slot.accumulateStereoOutput(0, mix);
		expect(mix).toEqual({ l: value, r: -value });
		const channels = capture.mock.lastCall[1];
		expect(channels[0]).toBe(value / 2);
		return channels;
	}
	const first = render(8, 1);
	expect(render(8, 2)).toBe(first);
	memory.grow(1);
	expect(render(8, 3).buffer).toBe(memory.buffer);
	render(8 + AYUMI_STRUCT_SIZE, 4);
});
