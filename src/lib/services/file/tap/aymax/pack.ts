import { concatBytes } from '../binary';

const LANES = 20;
const LIT_MAX = 128;
const MATCH_MIN = 3;
const MATCH_MAX = 130;
const WINDOW = 256;
const HEADER_SIZE = 8;
const BANK_SIZE = 16384;
const MAX_PACK_SIZE = BANK_SIZE * 2;
const ASSET_BANK_SIZE = 16384;
const SAMPLE_HEADER = 2;
const SAMPLE_DIR_ENTRY = 4;
const WAVETABLE_SIZE = 256;
const EV_START = 1;
const EV_MODIFY = 2;
const K_DDS_DUTY = 1;
const K_DDS_EDGE = 2;
const K_SAMPLE = 3;
const K_WAVETABLE = 4;
const K_DDS_SAMPLE = 5;

export interface AymaxImage {
	pack: Uint8Array;
	assetBanks: Uint8Array[];
	assetUsed: number[];
	packBank: number;
	packOffset: number;
	sampleCount: number;
	wavetableCount: number;
	kernelMask: number;
}

function keyOf(bytes: Uint8Array, offset: number): string {
	return `${bytes[offset]},${bytes[offset + 1]},${bytes[offset + 2]}`;
}

function longestMatches(data: Uint8Array): Array<[number, number]> {
	const best: Array<[number, number]> = new Array(data.length);
	const heads = new Map<string, number[]>();
	for (let position = 0; position < data.length; position++) best[position] = [0, 0];
	for (let position = 0; position <= data.length - MATCH_MIN; position++) {
		const key = keyOf(data, position);
		const chain = heads.get(key) ?? [];
		let bestLength = 0;
		let bestDistance = 0;
		const limit = Math.min(MATCH_MAX, data.length - position);
		for (let look = chain.length - 1; look >= 0; look--) {
			const source = chain[look]!;
			if (source < position - WINDOW) break;
			let length = MATCH_MIN;
			while (length < limit && data[source + length] === data[position + length]) length += 1;
			if (length > bestLength) {
				bestLength = length;
				bestDistance = position - source;
				if (bestLength === limit) break;
			}
		}
		best[position] = [bestLength, bestDistance];
		chain.push(position);
		heads.set(key, chain);
	}
	return best;
}

function packBlock(data: Uint8Array): Uint8Array {
	if (data.length === 0) return new Uint8Array();
	const matches = longestMatches(data);
	const cost = new Array<[number, number, number]>(data.length + 1);
	const choice = new Array<'lit' | 'match' | null>(data.length);
	const lengthChoice = new Array<number>(data.length);
	const distanceChoice = new Array<number>(data.length);
	const infinite: [number, number, number] = [1 << 30, 1 << 30, 1 << 30];
	cost[data.length] = [0, 0, 0];
	for (let position = data.length - 1; position >= 0; position--) {
		let best = infinite;
		let pick: 'lit' | 'match' = 'lit';
		let pickedLength = 1;
		let pickedDistance = 0;
		for (let literals = 1; literals <= Math.min(LIT_MAX, data.length - position); literals++) {
			const next = cost[position + literals]!;
			const candidate: [number, number, number] = [
				1 + literals + next[0],
				2 * literals + 1 + next[1],
				1 + next[2]
			];
			if (compareCost(candidate, best) < 0) {
				best = candidate;
				pick = 'lit';
				pickedLength = literals;
			}
		}
		const [matchLength, matchDistance] = matches[position]!;
		for (let length = MATCH_MIN; length <= matchLength; length++) {
			const next = cost[position + length]!;
			const candidate: [number, number, number] = [2 + next[0], length + 3 + next[1], 1 + next[2]];
			if (compareCost(candidate, best) < 0) {
				best = candidate;
				pick = 'match';
				pickedLength = length;
				pickedDistance = matchDistance;
			}
		}
		cost[position] = best;
		choice[position] = pick;
		lengthChoice[position] = pickedLength;
		distanceChoice[position] = pickedDistance;
	}
	const out: number[] = [];
	let position = 0;
	while (position < data.length) {
		if (choice[position] === 'lit') {
			const literals = lengthChoice[position]!;
			out.push(literals - 1);
			for (let index = 0; index < literals; index++) out.push(data[position + index]!);
			position += literals;
		} else {
			const length = lengthChoice[position]!;
			out.push(0x80 | (length - MATCH_MIN));
			out.push(distanceChoice[position]! & 0xff);
			position += length;
		}
	}
	return Uint8Array.from(out);
}

function compareCost(left: [number, number, number], right: [number, number, number]): number {
	if (left[0] !== right[0]) return left[0] - right[0];
	if (left[1] !== right[1]) return left[1] - right[1];
	return left[2] - right[2];
}

function interlace(lanes: readonly Uint8Array[], base: number): { body: Uint8Array; end: number } {
	const frames = lanes[0]?.length ?? 0;
	if (frames === 0) return { body: new Uint8Array(), end: base };
	const packed = lanes.map((lane) => packBlock(lane));
	const offsets = new Array<number>(LANES).fill(0);
	const remaining = new Array<number>(LANES).fill(0);
	const literals = new Array<boolean>(LANES).fill(false);
	const body: number[] = [];
	let cursor = base;
	for (let frame = 0; frame < frames; frame++) {
		if ((cursor & (BANK_SIZE - 1)) >= BANK_SIZE - 256) {
			const pad = (BANK_SIZE - (cursor & (BANK_SIZE - 1))) & (BANK_SIZE - 1);
			for (let index = 0; index < pad; index++) body.push(0);
			cursor += pad;
		}
		for (let lane = 0; lane < LANES; lane++) {
			const stream = packed[lane]!;
			if (remaining[lane] === 0) {
				const header = stream[offsets[lane]!]!;
				const aux = stream[offsets[lane]! + 1]!;
				offsets[lane]! += 2;
				body.push(header, aux);
				cursor += 2;
				if (header & 0x80) {
					literals[lane] = false;
					remaining[lane] = (header & 0x7f) + MATCH_MIN - 1;
				} else {
					literals[lane] = true;
					remaining[lane] = header + 1 - 1;
				}
			} else if (literals[lane]) {
				body.push(stream[offsets[lane]!]!);
				offsets[lane]! += 1;
				cursor += 1;
				remaining[lane]! -= 1;
			} else {
				remaining[lane]! -= 1;
			}
		}
	}
	return { body: Uint8Array.from(body), end: cursor };
}

function packLayout(lanes: Uint8Array[], loopFrame: number, bankOffset: number): Uint8Array {
	const frames = lanes[0]?.length ?? 0;
	if (frames === 0) throw new Error('AYMax export has no frames');
	if (loopFrame < 0 || loopFrame >= frames) {
		throw new Error(`AYMax loop frame ${loopFrame} is outside the track`);
	}
	const dataOffset = bankOffset + HEADER_SIZE;
	const prefix = interlace(
		lanes.map((lane) => lane.subarray(0, loopFrame)),
		dataOffset
	);
	const loop = interlace(
		lanes.map((lane) => lane.subarray(loopFrame)),
		prefix.end
	);
	const header = new Uint8Array(HEADER_SIZE);
	const view = new DataView(header.buffer);
	view.setUint16(0, frames, true);
	view.setUint16(2, loopFrame, true);
	view.setUint16(4, prefix.end, true);
	view.setUint16(6, dataOffset, true);
	return concatBytes([header, prefix.body, loop.body]);
}

function isDutyEvent(controlLow: number, controlHigh: number): boolean {
	const event = controlHigh & 3;
	const kernel = (controlLow >> 4) & 7;
	return (event === EV_START || event === EV_MODIFY) && (kernel === K_DDS_DUTY || kernel === K_DDS_EDGE);
}

function encodeDuty(lanes: Uint8Array[], loopFrame: number): boolean[] {
	const frames = lanes[0]!.length;
	const mask = new Array<boolean>(frames).fill(false);
	for (const [start, end] of [
		[0, loopFrame],
		[loopFrame, frames]
	] as const) {
		let previous = 0;
		let first = true;
		for (let frame = start; frame < end; frame++) {
			lanes[14]![frame] = lanes[14]![frame]! & 0x7f;
			if (!isDutyEvent(lanes[14]![frame]!, lanes[15]![frame]!)) continue;
			const value = lanes[17]![frame]!;
			lanes[17]![frame] = (value - previous) & 0xff;
			previous = value;
			mask[frame] = true;
			if (first) {
				lanes[14]![frame] = lanes[14]![frame]! | 0x80;
				first = false;
			}
		}
	}
	return mask;
}

function fillLane(lane: Uint8Array, mask: readonly boolean[], repeat: boolean): Uint8Array {
	if (!repeat) return lane;
	const out = lane.slice();
	let previous = 0;
	for (let frame = 0; frame < out.length; frame++) {
		if (mask[frame]) previous = out[frame]!;
		else out[frame] = previous;
	}
	return out;
}

function runtimeNodes(packed: Uint8Array, outLength: number): number {
	let offset = 0;
	let produced = 0;
	let nodes = 0;
	while (produced < outLength) {
		const header = packed[offset]!;
		offset += 1;
		if (header & 0x80) {
			const length = (header & 0x7f) + MATCH_MIN;
			offset += 1;
			nodes += length + 3;
			produced += length;
		} else {
			const length = header + 1;
			offset += length;
			nodes += 2 * length + 1;
			produced += length;
		}
	}
	return nodes;
}

function blockCost(data: Uint8Array, loopFrame: number): [number, number] {
	const prefix = packBlock(data.subarray(0, loopFrame));
	const loop = packBlock(data.subarray(loopFrame));
	return [
		prefix.length + loop.length,
		runtimeNodes(prefix, loopFrame) + runtimeNodes(loop, data.length - loopFrame)
	];
}

function buildLanes(psg: Uint8Array, events: Uint8Array): { lanes: Uint8Array[]; entryMask: boolean[] } {
	if (psg.length % 16 !== 0) throw new Error('AYMax PSG stream is not a record multiple');
	if (events.length % 4 !== 0) throw new Error('AYMax event stream is not an entry multiple');
	const frames = psg.length / 16;
	const lanes = Array.from({ length: LANES }, () => new Uint8Array(frames));
	const entryMask = new Array<boolean>(frames).fill(false);
	let eventIndex = 0;
	for (let frame = 0; frame < frames; frame++) {
		const record = psg.subarray(frame * 16, frame * 16 + 16);
		for (let lane = 0; lane < 16; lane++) lanes[lane]![frame] = record[lane]!;
		if ((record[15]! & 3) === EV_START || (record[15]! & 3) === EV_MODIFY) {
			const entry = events.subarray(eventIndex * 4, eventIndex * 4 + 4);
			if (entry.length < 4) throw new Error(`frame ${frame}: event stream exhausted`);
			for (let lane = 0; lane < 4; lane++) lanes[16 + lane]![frame] = entry[lane]!;
			entryMask[frame] = true;
			eventIndex += 1;
		}
	}
	if (eventIndex * 4 !== events.length) throw new Error('AYMax event stream does not match the PSG records');
	return { lanes, entryMask };
}

export function kernelMask(psg: Uint8Array, events: Uint8Array): number {
	const { lanes, entryMask } = buildLanes(psg, events);
	let mask = 0;
	for (let frame = 0; frame < entryMask.length; frame++) {
		if (!entryMask[frame]) continue;
		mask |= 1 << ((lanes[14]![frame]! >> 4) & 7);
	}
	return mask;
}

function packNibble(codes: readonly number[]): Uint8Array {
	const out = new Uint8Array(Math.ceil(codes.length / 2));
	for (let index = 0; index < codes.length; index += 2) {
		const low = index + 1 < codes.length ? codes[index + 1]! : 0;
		out[index >> 1] = ((codes[index]! << 4) | low) & 0xff;
	}
	return out;
}

interface AssetLayout {
	banks: Uint8Array[];
	used: number[];
	sampleCount: number;
	wavetableCount: number;
}

function align(value: number, alignment: number): number {
	return (value + alignment - 1) & ~(alignment - 1);
}

function layoutAssets(samples: readonly number[][], wavetables: readonly Uint8Array[]): AssetLayout {
	if (samples.length > 63) throw new Error('at most 63 samples fit the AYMax directory');
	const dataBase = SAMPLE_HEADER + SAMPLE_DIR_ENTRY * samples.length;
	const images = [new Uint8Array(dataBase), new Uint8Array()];
	images[0]![0] = samples.length & 0xff;
	const cursors = [dataBase, 0];
	if (wavetables.length > 0) {
		const cursor = align(dataBase, WAVETABLE_SIZE);
		const waveSize = wavetables.length * WAVETABLE_SIZE;
		if (cursor + waveSize > ASSET_BANK_SIZE) {
			throw new Error('all wavetables must fit one shared asset bank');
		}
		const grown = new Uint8Array(cursor + waveSize);
		grown.set(images[0]!);
		let write = cursor;
		for (const table of wavetables) {
			grown.set(table, write);
			write += table.length;
		}
		images[0] = grown;
		cursors[0] = cursor + waveSize;
	}
	for (let sampleIndex = 0; sampleIndex < samples.length; sampleIndex++) {
		const packed = packNibble(samples[sampleIndex]!);
		const bank = cursors.findIndex((cursor) => cursor + packed.length <= ASSET_BANK_SIZE);
		if (bank < 0) throw new Error('AYMax assets exceed two 16KB banks');
		const stored = cursors[bank]! | (bank ? 0x8000 : 0);
		const directory = SAMPLE_HEADER + sampleIndex * SAMPLE_DIR_ENTRY;
		images[0]![directory] = stored & 0xff;
		images[0]![directory + 1] = stored >> 8;
		images[0]![directory + 2] = packed.length & 0xff;
		images[0]![directory + 3] = packed.length >> 8;
		const grown = new Uint8Array(cursors[bank]! + packed.length);
		grown.set(images[bank]!);
		grown.set(packed, cursors[bank]!);
		images[bank] = grown;
		cursors[bank]! += packed.length;
	}
	const bankCount = cursors[1]! > 0 ? 2 : 1;
	return {
		banks: images.slice(0, bankCount),
		used: cursors.slice(0, bankCount),
		sampleCount: samples.length,
		wavetableCount: wavetables.length
	};
}

export function packAymax(
	psg: Uint8Array,
	events: Uint8Array,
	samples: readonly number[][],
	wavetables: readonly Uint8Array[],
	loopFrame: number
): AymaxImage {
	const assets = layoutAssets(samples, wavetables);
	const tailIndex = assets.banks.length - 1;
	const tailBank = tailIndex === 0 ? 4 : 6;
	const tailOffset = assets.used[tailIndex] ?? 0;
	const tailFitsHeader = tailOffset <= ASSET_BANK_SIZE - 256 - HEADER_SIZE;
	let pack = tryPack(psg, events, loopFrame, tailFitsHeader ? tailOffset : 0);
	let packBank = 0;
	let packOffset = 0;
	const imageBanks = assets.banks.map((bank) => bank.slice());
	if (tailFitsHeader && tailOffset + pack.length <= ASSET_BANK_SIZE) {
		const bank = new Uint8Array(Math.max(imageBanks[tailIndex]!.length, tailOffset + pack.length));
		bank.set(imageBanks[tailIndex]!);
		bank.set(pack, tailOffset);
		imageBanks[tailIndex] = bank;
		assets.used[tailIndex] = tailOffset + pack.length;
		packBank = tailBank;
		packOffset = tailOffset;
	} else if (tailFitsHeader) {
		pack = tryPack(psg, events, loopFrame, 0);
	}
	if (pack.length > MAX_PACK_SIZE) {
		throw new Error(`AYMax packed track is ${pack.length} bytes; the limit is ${MAX_PACK_SIZE}`);
	}
	return {
		pack,
		assetBanks: imageBanks.map((bank) => bank.slice()),
		assetUsed: assets.used.slice(0, imageBanks.length),
		packBank,
		packOffset,
		sampleCount: samples.length,
		wavetableCount: wavetables.length,
		kernelMask: kernelMask(psg, events)
	};
}

function tryPack(psg: Uint8Array, events: Uint8Array, loopFrame: number, bankOffset: number): Uint8Array {
	const { lanes, entryMask } = buildLanes(psg, events);
	const dutyMask = encodeDuty(lanes, loopFrame);
	const final = lanes.slice(0, 16);
	for (let lane = 16; lane < LANES; lane++) {
		const mask = lane === 17 ? dutyMask : entryMask;
		const zero = fillLane(lanes[lane]!, mask, false);
		const repeated = fillLane(lanes[lane]!, mask, true);
		const zeroCost = blockCost(zero, loopFrame);
		const repeatCost = blockCost(repeated, loopFrame);
		const preferRepeat =
			repeatCost[0] < zeroCost[0] || (repeatCost[0] === zeroCost[0] && repeatCost[1] < zeroCost[1]);
		final.push(preferRepeat ? repeated : zero);
	}
	return packLayout(final, loopFrame, bankOffset);
}
