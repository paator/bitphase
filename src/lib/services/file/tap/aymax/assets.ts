import { AY_VARIANT_YM, VT_U16, VT_U32, VT_U8 } from '../../taym/spec';

export const CPU_HZ = 3_546_900;
export const QUANT_T = 228;
export const QUANT_HZ = CPU_HZ / QUANT_T;
export const DDS_SAMPLE_HZ = QUANT_HZ / 2;
export const DDS_SAMPLE_GUARD_CODES = 16;
export const WAVETABLE_SIZE = 256;
export const MIN_WAVETABLE_ITEMS = 3;
export const R13 = 13;
export const R13_NO_WRITE = 0xff;
export const MAX_TABLE_ENTRIES = 255;

export const RECORD_ORDER = [0, 1, 2, 3, 4, 5, 6, 11, 12, 13, 7, 8, 9, 10] as const;

export const AY_REG_MASKS = [0xff, 0x0f, 0xff, 0x0f, 0xff, 0x0f, 0x1f, 0xff, 0x1f, 0x1f, 0x1f, 0xff, 0xff, 0x0f];

const AY_DAC = [
	0, 0.00999465934234, 0.0144502937362, 0.0210574502174, 0.0307011520562, 0.0455481803616,
	0.0644998855573, 0.107362478065, 0.126588845655, 0.20498970016, 0.292210269322, 0.372838941024,
	0.492530708782, 0.635324635691, 0.805584802014, 1
];

const YM_DAC = [
	0, 0.00772106507973, 0.0139620050355, 0.0200198367285, 0.029694056611, 0.0403906309606,
	0.0583352407111, 0.0777752346075, 0.111085679408, 0.148485542077, 0.211551079576, 0.281101701381,
	0.400427252613, 0.53443198291, 0.75800717174, 1
];

export function dacTable(variant: number): readonly number[] {
	return variant === AY_VARIANT_YM ? YM_DAC : AY_DAC;
}

export function ampFullScale(valueType: number): number {
	if (valueType === VT_U8) return 0xff;
	if (valueType === VT_U16) return 0xffff;
	if (valueType === VT_U32) return 0xffffffff;
	return 0xff;
}

export function combineAmpCode(
	table: readonly number[],
	volumeCode: number,
	amplitude: number,
	fullScale: number
): number {
	const linear = table[volumeCode & 0x0f]! * (fullScale ? amplitude / fullScale : 0);
	let best = 0;
	let bestDistance = Math.abs(table[0]! - linear);
	for (let code = 0; code < 16; code++) {
		const distance = Math.abs(table[code]! - linear);
		if (distance <= bestDistance) {
			best = code;
			bestDistance = distance;
		}
	}
	return best;
}

export function parsePsg(data: Uint8Array): number[][] {
	if (data.length < 16 || data[0] !== 0x50 || data[1] !== 0x53 || data[2] !== 0x47 || data[3] !== 0x1a) {
		throw new Error('TAYM PSG0 chunk is not a PSG dump');
	}
	const shadow = new Array<number>(14).fill(0);
	shadow[R13] = R13_NO_WRITE;
	const frames: number[][] = [];
	let started = false;
	let index = 16;
	const commit = (): void => {
		frames.push(shadow.slice());
		shadow[R13] = R13_NO_WRITE;
	};
	while (index < data.length) {
		const command = data[index]!;
		if (command === 0xfd) break;
		if (command === 0xff) {
			if (started) commit();
			started = true;
			index += 1;
		} else if (command === 0xfe) {
			if (index + 1 >= data.length) throw new Error('Truncated PSG repeat');
			const repeatCount = data[index + 1]! * 4;
			index += 2;
			started = true;
			for (let repeat = 0; repeat < repeatCount; repeat++) commit();
		} else {
			if (index + 1 >= data.length) throw new Error('Truncated PSG register write');
			if (command < shadow.length) shadow[command] = data[index + 1]!;
			index += 2;
		}
	}
	if (started) commit();
	return frames;
}

export function recordBytes(registers: readonly number[], control: number): Uint8Array {
	const record = new Uint8Array(16);
	for (let index = 0; index < RECORD_ORDER.length; index++) {
		record[index] = registers[RECORD_ORDER[index]!]! & 0xff;
	}
	record[14] = control & 0xff;
	record[15] = (control >> 8) & 0xff;
	return record;
}

export function eventBytes(valueB: number, duty: number, timer: number): Uint8Array {
	return Uint8Array.of(valueB & 0xff, duty & 0xff, timer & 0xff, (timer >> 8) & 0xff);
}

export function controlWord(event: number, kernel = 0, target = 0): number {
	if (event === 0 || event === 3) return event << 8;
	return (event << 8) | ((kernel & 7) << 4) | (target & 0x0f);
}

export class SampleTable {
	private readonly entries: number[][] = [];
	private readonly index = new Map<string, number>();

	list(): number[][] {
		return this.entries;
	}

	intern(codes: readonly number[]): number {
		if (codes.length === 0) throw new Error('empty sample');
		for (const code of codes) {
			if (code < 0 || code > 15) throw new Error('sample code outside 0..15');
		}
		const key = codes.join(',');
		const existing = this.index.get(key);
		if (existing !== undefined) return existing;
		if (this.entries.length >= MAX_TABLE_ENTRIES) throw new Error('sample table exceeds 255 entries');
		const stored = [...codes];
		this.index.set(key, this.entries.length);
		this.entries.push(stored);
		return this.entries.length - 1;
	}
}

export class WavetableTable {
	private readonly entries: Uint8Array[] = [];
	private readonly index = new Map<string, number>();

	list(): Uint8Array[] {
		return this.entries;
	}

	intern(values: readonly number[], freqs: readonly number[], where: string): number {
		if (values.length < MIN_WAVETABLE_ITEMS || values.length > WAVETABLE_SIZE) {
			throw new Error(`${where}: wavetable has ${values.length} items; expected 3..256`);
		}
		const steps = wavetableFreqs(freqs, values.length, where);
		const durations = steps.map((freq) => 1 / freq);
		const durationSum = durations.reduce((sum, value) => sum + value, 0);
		const remaining = WAVETABLE_SIZE - values.length;
		const rawExtra = durations.map((duration) => (duration / durationSum) * remaining);
		const extra = rawExtra.map((value) => Math.floor(value));
		let residue = remaining - extra.reduce((sum, value) => sum + value, 0);
		const order = values.map((_, item) => item).sort((left, right) => {
			const delta = rawExtra[right]! - extra[right]! - (rawExtra[left]! - extra[left]!);
			if (delta !== 0) return delta;
			return left - right;
		});
		for (const item of order) {
			if (residue <= 0) break;
			extra[item]! += 1;
			residue -= 1;
		}
		const table = new Uint8Array(WAVETABLE_SIZE);
		let cursor = 0;
		for (let item = 0; item < values.length; item++) {
			const count = extra[item]! + 1;
			table.fill(values[item]! & 0xff, cursor, cursor + count);
			cursor += count;
		}
		const key = [...table].join(',');
		const existing = this.index.get(key);
		if (existing !== undefined) return existing;
		if (this.entries.length >= MAX_TABLE_ENTRIES) throw new Error('wavetable bank exceeds 255 entries');
		this.index.set(key, this.entries.length);
		this.entries.push(table);
		return this.entries.length - 1;
	}
}

function wavetableFreqs(freqs: readonly number[], count: number, where: string): number[] {
	const steps = freqs.length === 1 ? new Array<number>(count).fill(freqs[0]!) : [...freqs];
	if (steps.length !== count || steps.some((freq) => freq <= 0)) {
		throw new Error(`${where}: wavetable needs one positive frequency per value`);
	}
	return steps;
}

export function cookWavetableRate(freqs: readonly number[], count: number, where: string): number {
	const steps = wavetableFreqs(freqs, count, where);
	const cycle = steps.reduce((sum, freq) => sum + 1 / freq, 0);
	const increment = Math.round((65536 * (1 / cycle)) / QUANT_HZ);
	return Math.max(0, Math.min(increment, 0xffff));
}

export function upsampleSampleCodes(codes: readonly number[], srcRate: number, dstRate: number): number[] {
	if (dstRate < srcRate) throw new Error('sample output rate is below source rate');
	const count = Math.ceil((codes.length * dstRate) / srcRate);
	const out: number[] = [];
	for (let index = 0; index < count; index++) {
		const position = (index * srcRate) / dstRate;
		const low = Math.min(codes.length - 1, Math.floor(position));
		const high = Math.min(codes.length - 1, low + 1);
		const value = codes[low]! + (codes[high]! - codes[low]!) * (position - low);
		out.push(Math.floor(value + 0.5));
	}
	return out;
}

export function padDdsSampleCodes(
	codes: readonly number[],
	rate: number,
	frameRate: number
): { codes: number[]; stopFrames: number } {
	if (frameRate <= 0) throw new Error('sample frame rate must be positive');
	const stopFrames = Math.max(1, Math.ceil((codes.length * frameRate) / rate));
	const boundary = Math.ceil((stopFrames * rate) / frameRate);
	const padded = Math.max(codes.length, boundary) + DDS_SAMPLE_GUARD_CODES;
	return { codes: [...codes, ...new Array<number>(padded - codes.length).fill(0)], stopFrames };
}

export function cookDdsSampleRate(freq: number, frame: number): number {
	if (!(freq > 0 && freq <= DDS_SAMPLE_HZ)) {
		throw new Error(
			`frame ${frame}: DDS sample rate ${freq} is outside player range 0..${DDS_SAMPLE_HZ.toFixed(1)} Hz`
		);
	}
	return Math.max(1, Math.min(Math.floor((freq * 65536) / DDS_SAMPLE_HZ), 0xffff));
}

export function validateSampleRate(freq: number, location: string): void {
	if (!(freq > 0 && freq <= QUANT_HZ)) {
		throw new Error(`${location}: sample rate ${freq} is outside player range 0..${QUANT_HZ.toFixed(1)} Hz`);
	}
}
