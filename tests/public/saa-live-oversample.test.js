import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import SaaSoundEngine, { createSaaSoundEngine } from '../../public/saa/saa-engine.js';
import { saaWasmImports } from '../../public/saa/saa-wasm-imports.js';
import { SaaWorkletSlot } from '../../public/saa/saa-worklet-slot.js';

const wasmBuffer = readFileSync('public/saa/saasound.wasm');

describe('SAA oversampling', () => {
	afterEach(() => {
		vi.restoreAllMocks();
		vi.unstubAllGlobals();
	});

	it('uses 4x for the live worklet engine', async () => {
		vi.stubGlobal('sampleRate', 44100);
		const setOversample = vi.spyOn(SaaSoundEngine.prototype, 'setOversample');
		const slot = new SaaWorkletSlot({ postMessage() {} }, 0);

		await slot.handleInit({ wasmBuffer });

		expect(setOversample).toHaveBeenCalledWith(2);
	});

	it('leaves other engines, such as WAV export, at the library default', async () => {
		const setOversample = vi.spyOn(SaaSoundEngine.prototype, 'setOversample');
		const { instance } = await WebAssembly.instantiate(wasmBuffer, saaWasmImports());

		createSaaSoundEngine(instance.exports, 8000000, 44100);

		expect(setOversample).not.toHaveBeenCalled();
	});

	it('keeps the same loudness at 4x', async () => {
		const peak = async (exponent) => {
			const { instance } = await WebAssembly.instantiate(wasmBuffer, saaWasmImports());
			const engine = createSaaSoundEngine(instance.exports, 8000000, 44100);
			if (exponent !== undefined) engine.setOversample(exponent);
			engine.write(0, 0xff);
			engine.write(8, 100);
			engine.write(16, 3);
			engine.write(20, 1);
			let max = 0;
			for (let i = 0; i < 2000; i++) max = Math.max(max, Math.abs(engine.generate().left));
			return max;
		};

		const reference = await peak();
		expect(reference).toBeGreaterThan(0);
		expect(await peak(2)).toBeCloseTo(reference, 3);
	});
});
