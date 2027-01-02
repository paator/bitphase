import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Chip } from '@/lib/chips/types';
import type { ChipProcessor, SlotProcessor } from '@/lib/chips/base/processor';
import { AudioService } from '@/lib/services/audio/audio-service';

class FakeAudioContext {
	destination = {};
	audioWorklet = { addModule: vi.fn(async () => undefined) };
	createGain() {
		return { connect() {}, gain: { value: 1 } };
	}
	state = 'running';
	async resume() {}
	async close() {}
}

class FakeAudioWorkletNode {
	port: {
		onmessage: ((event: MessageEvent) => void) | null;
		postMessage: (data: unknown) => void;
	};
	connect() {}
	disconnect() {}

	constructor() {
		const port = {
			onmessage: null as ((event: MessageEvent) => void) | null,
			postMessage(data: unknown) {
				const message = data as { type?: string; chipIndex?: number };
				if (message.type !== 'init') return;
				const chipIndex = message.chipIndex;
				queueMicrotask(() => {
					initCount += 1;
					const type = failedInits.has(initCount) ? 'slot_init_failed' : 'slot_ready';
					port.onmessage?.({ data: { type, chipIndex } } as MessageEvent);
				});
			}
		};
		this.port = port;
	}
}

let initCount = 0;
let failedInits = new Set<number>();
let fetchCount = 0;
let failFetches = 0;
let holdFetch = false;
let resolveHeldFetch: ((response: Response) => void) | null = null;

function wasmResponse(): Response {
	const bytes = new Uint8Array([1, 2, 3, 4]);
	return {
		ok: true,
		arrayBuffer: async () =>
			bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength)
	} as Response;
}

function createChip(settingsScope = 'ay'): { chip: Chip; indexes: number[] } {
	const indexes: number[] = [];
	const chip = {
		type: 'ay',
		wasmUrl: 'chips/ay.wasm',
		audioSlotKind: 'ayumi',
		schema: { channelLabels: ['A'] },
		processorMap: () => {
			let chipIndex = -1;
			const processor = {
				chip,
				bindChipIndex: (index: number) => {
					chipIndex = index;
					indexes.push(index);
				},
				subscribeToSettings: vi.fn(),
				unsubscribeFromSettings: vi.fn(),
				initialize: (_wasm: ArrayBuffer, node: AudioWorkletNode) => {
					node.port.postMessage({ type: 'init', chipIndex, slotKind: 'ayumi' });
				},
				setWaveformCallback: vi.fn(),
				setChannelLevelsCallback: vi.fn(),
				setChannelDebugCallback: vi.fn(),
				setChannelDebugUpdateCallback: vi.fn()
			} as unknown as SlotProcessor;
			return Object.assign(processor, { slots: [{ processor, settingsScope }] });
		}
	} as unknown as Chip;
	return { chip, indexes };
}

describe('AudioService chip setup', () => {
	let service: AudioService;

	beforeEach(() => {
		initCount = 0;
		failedInits = new Set();
		fetchCount = 0;
		failFetches = 0;
		holdFetch = false;
		resolveHeldFetch = null;
		vi.stubGlobal('AudioContext', FakeAudioContext);
		vi.stubGlobal('AudioWorkletNode', FakeAudioWorkletNode);
		vi.stubGlobal('fetch', () => {
			fetchCount += 1;
			if (failFetches > 0) {
				failFetches -= 1;
				return Promise.reject(new Error('wasm unavailable'));
			}
			if (holdFetch) {
				holdFetch = false;
				return new Promise<Response>((resolve) => {
					resolveHeldFetch = resolve;
				});
			}
			return Promise.resolve(wasmResponse());
		});
		service = new AudioService();
	});

	afterEach(async () => {
		await service.dispose();
		vi.unstubAllGlobals();
	});

	it('removes resume listeners when disposed', async () => {
		const add = vi.spyOn(document, 'addEventListener');
		const remove = vi.spyOn(document, 'removeEventListener');
		const created = new AudioService();
		const resumeEvents = ['keydown', 'mousedown', 'touchstart', 'touchend', 'click'];
		expect(add.mock.calls.filter(([type]) => resumeEvents.includes(String(type)))).toHaveLength(5);

		await created.dispose();

		expect(remove.mock.calls.filter(([type]) => resumeEvents.includes(String(type)))).toHaveLength(
			5
		);
		add.mockRestore();
		remove.mockRestore();
	});

	it('loads the audio module before any chip is added', () => {
		const context = (service as unknown as { _audioContext: FakeAudioContext })._audioContext;

		expect(context.audioWorklet.addModule).toHaveBeenCalledOnce();
	});

	it('claims media playback before the audio starts, so that the first note is heard', () => {
		const audioSession = { type: 'auto' };
		vi.stubGlobal('navigator', { audioSession });
		const context = (service as unknown as { _audioContext: FakeAudioContext })._audioContext;
		context.state = 'suspended';
		let typeAtResume = '';
		context.resume = async () => void (typeAtResume = audioSession.type);

		document.dispatchEvent(new Event('touchend'));

		expect(typeAtResume).toBe('playback');
	});

	it('wakes audio that was interrupted after the first tap', async () => {
		const resume = vi.fn(async () => undefined);
		class InterruptedContext extends FakeAudioContext {
			state = 'running';
			resume = resume;
			constructor() {
				super();
				context = this;
			}
		}
		let context!: InterruptedContext;
		vi.stubGlobal('AudioContext', InterruptedContext);
		const created = new AudioService();

		document.dispatchEvent(new Event('touchend'));
		expect(resume).not.toHaveBeenCalled();

		context.state = 'interrupted';
		document.dispatchEvent(new Event('touchend'));
		expect(resume).toHaveBeenCalledTimes(1);

		created.playFromRow(0);
		expect(resume).toHaveBeenCalledTimes(2);
		await created.dispose();
	});

	it('keeps the song slot aligned when the first load fails and the retry succeeds', async () => {
		failFetches = 1;
		const { chip, indexes } = createChip();

		await expect(service.addChipProcessor(chip)).rejects.toThrow('wasm unavailable');
		expect(service.chipProcessors).toHaveLength(0);

		await service.addChipProcessor(chip);

		expect(service.chipProcessors).toHaveLength(1);
		expect(indexes).toEqual([0]);
		expect(fetchCount).toBe(2);
	});

	it('removes a processor whose worklet slot fails before another chip is added', async () => {
		failedInits = new Set([2]);
		const first = createChip();
		const second = createChip();

		await service.addChipProcessor(first.chip);
		await expect(service.addChipProcessor(second.chip)).rejects.toThrow(
			'Audio slot failed to initialize'
		);

		expect(service.chipProcessors).toHaveLength(1);
		expect(first.indexes.at(-1)).toBe(0);
		expect(second.indexes).toEqual([1]);
	});

	it('does not keep a processor when setup is cancelled before it is committed', async () => {
		holdFetch = true;
		const { chip } = createChip();
		const pending = service.addChipProcessor(chip);
		await vi.waitUntil(() => resolveHeldFetch !== null);

		service.clearChipProcessors();
		resolveHeldFetch?.(wasmResponse());

		await expect(pending).resolves.toBeUndefined();
		expect(service.chipProcessors).toHaveLength(0);
	});

	it('waits for remaining slots after a chip is removed', async () => {
		const first = createChip();
		const second = createChip();
		await service.addChipProcessor(first.chip);
		await service.addChipProcessor(second.chip);
		const initsBeforeRemove = initCount;

		service.removeChipProcessor(0);
		await vi.waitUntil(() => initCount > initsBeforeRemove);

		expect(service.chipProcessors).toHaveLength(1);
		expect(second.indexes.at(-1)).toBe(0);
		expect(initCount).toBe(initsBeforeRemove + 1);
	});

	it('keeps the settings scope of a processor when the mixer is rebuilt', async () => {
		await service.addChipProcessor(createChip().chip);
		await service.addChipProcessor(createChip('ym2203/ssg').chip);
		const [first, second] = service.chipProcessors.map(({ slots }) => slots[0]!.processor);
		const { chipSettings } = service;
		expect(first!.subscribeToSettings).toHaveBeenLastCalledWith(chipSettings.forScope('ay'));

		service.removeChipProcessor(0);
		await vi.waitUntil(() => vi.mocked(second!.subscribeToSettings).mock.calls.length === 2);

		expect(second!.subscribeToSettings).toHaveBeenLastCalledWith(
			chipSettings.forScope('ym2203/ssg')
		);
	});

	it('does not stop playback when a late slot failure has no waiter', async () => {
		const { chip } = createChip();
		await service.addChipProcessor(chip);
		const stop = vi.spyOn(service, 'stop');
		const mixer = (service as unknown as { _mixerNode: FakeAudioWorkletNode | null })
			._mixerNode;
		mixer?.port.onmessage?.({
			data: { type: 'slot_init_failed', chipIndex: 0 }
		} as MessageEvent);

		expect(stop).not.toHaveBeenCalled();
	});
});
