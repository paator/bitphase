import { registerAudioSlotKind } from './audio-slot-registry.js';
import { AyumiSlot } from '../ay/ayumi-slot.js';
import { NesWorkletSlot } from '../nes/nes-worklet-slot.js';
import { SaaWorkletSlot } from '../saa/saa-worklet-slot.js';
import { OpllWorkletSlot } from '../opll/opll-worklet-slot.js';
import { OpnWorkletSlot } from '../opn/opn-worklet-slot.js';

registerAudioSlotKind('ayumi', (port, chipIndex, sharedTimeline, initData) => {
	const slot = new AyumiSlot(port, chipIndex, sharedTimeline);
	void slot.handleMessage({ type: 'init', wasmBuffer: initData.wasmBuffer });
	return slot;
});

registerAudioSlotKind('nes', (port, chipIndex, sharedTimeline, initData) => {
	const slot = new NesWorkletSlot(port, chipIndex, sharedTimeline);
	void slot.handleMessage({ type: 'init', wasmBuffer: initData.wasmBuffer });
	return slot;
});

registerAudioSlotKind('saa', (port, chipIndex, sharedTimeline, initData) => {
	const slot = new SaaWorkletSlot(port, chipIndex, sharedTimeline);
	void slot.handleMessage({ type: 'init', wasmBuffer: initData.wasmBuffer });
	return slot;
});

registerAudioSlotKind('opll', (port, chipIndex, sharedTimeline, initData) => {
	const slot = new OpllWorkletSlot(port, chipIndex, sharedTimeline);
	void slot.handleMessage({ type: 'init', wasmBuffer: initData.wasmBuffer });
	return slot;
});

registerAudioSlotKind('opn', (port, chipIndex, sharedTimeline, initData) => {
	const slot = new OpnWorkletSlot(port, chipIndex, sharedTimeline);
	void slot.handleMessage({ type: 'init', wasmBuffer: initData.wasmBuffer });
	return slot;
});
