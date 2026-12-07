const REGISTER_COUNT = 14;
const BANK_LIMIT = 16382;
const HARDWARE_BANKS = [0, 1, 3, 4, 6, 7] as const;

const TAG_EOF = 0;
const TAG_BANKSWITCH = 3;
const TAG_SINGLELZ = 6;

export interface PsgPackOptions {
	lz: boolean;
	multi: boolean;
	oneput: boolean;
	bankswitch: boolean;
}

export const spectrumPsgPackOptions: PsgPackOptions = {
	lz: true,
	multi: true,
	oneput: true,
	bankswitch: true
};

interface Token {
	tag: number;
	encoding: Uint8Array;
}

function keyOf(bytes: Uint8Array): string {
	let text = '';
	for (const byte of bytes) text += String.fromCharCode(byte);
	return text;
}

function bytesOf(values: number[]): Uint8Array {
	return Uint8Array.from(values.map((value) => value & 0xff));
}

class PsgReader {
	private offset = 0;

	constructor(private readonly data: Uint8Array) {}

	get(): number {
		if (this.offset >= this.data.length) return -1;
		return this.data[this.offset++]!;
	}
}

function singleBit(used: number): boolean {
	return used !== 0 && (used & (used - 1)) === 0;
}

function packTokens(data: Uint8Array, options: PsgPackOptions, firstBank: number): Token[] {
	if (
		data.length < 16 ||
		data[0] !== 0x50 ||
		data[1] !== 0x53 ||
		data[2] !== 0x47 ||
		data[3] !== 0x1a
	) {
		throw new Error('PSG player export expected a PSG dump');
	}
	const reader = new PsgReader(data.subarray(16));
	const registers = new Uint8Array(REGISTER_COUNT);
	const tokens: Token[] = [];
	let numSync = 0;
	let numPrevSync = 0;
	let used = 0;
	let only = -1;
	let continued = true;

	const emitSync = (consumeOne: boolean): void => {
		let count = numSync;
		numSync = 0;
		if (count <= 0) return;
		if (consumeOne) count -= 1;
		while (count > 63) {
			tokens.push({ tag: 1, encoding: bytesOf([0x3f]) });
			count -= 63;
		}
		if (count > 0) tokens.push({ tag: 1, encoding: bytesOf([count]) });
	};

	const emitFrame = (): void => {
		if (used === 0) return;
		if (options.oneput && singleBit(used)) {
			tokens.push({
				tag: 2,
				encoding: bytesOf([0x40 | only, registers[only]!])
			});
			return;
		}
		const payload = [0xc0 | (used & 0x3f), used >> 6];
		let bits = used;
		for (let index = 0; index < REGISTER_COUNT; index++) {
			if (bits & 1) payload.push(registers[index]!);
			bits >>= 1;
		}
		tokens.push({ tag: 7, encoding: bytesOf(payload) });
	};

	const update = (writes: Array<[number, number]>): number => {
		used = 0;
		only = -1;
		let changes = 0;
		for (const [register, value] of writes) {
			if (register < 0 || register >= REGISTER_COUNT) continue;
			if (registers[register] !== value) {
				used |= 1 << register;
				registers[register] = value;
				only = register;
				changes += 1;
			}
		}
		return changes;
	};

	const parseFrame = (): boolean => {
		const writes: Array<[number, number]> = [];
		numSync += numPrevSync;
		numPrevSync = 0;
		while (true) {
			const marker = reader.get();
			if (marker < 0) return false;
			if (marker === 0xff) {
				numSync += 1;
				continue;
			}
			if (marker === 0xfe) {
				const count = reader.get();
				if (count < 0) throw new Error('Truncated PSG repeat');
				numSync += 4 * count;
				continue;
			}
			if (marker === 0xfd) return false;
			let register = marker;
			while (true) {
				if (register >= 16 && register < 252) {
					throw new Error('PSG player export cannot pack MSX register writes');
				}
				const value = reader.get();
				if (value < 0) throw new Error('Truncated PSG register write');
				writes.push([register, value]);
				const next = reader.get();
				if (next < 0 || next === 0xfd) {
					update(writes);
					return false;
				}
				if (next === 0xff) {
					numPrevSync = 1;
					update(writes);
					return true;
				}
				if (next === 0xfe) {
					const count = reader.get();
					if (count <= 0) throw new Error('Truncated PSG repeat');
					numPrevSync = count * 4;
					update(writes);
					return true;
				}
				register = next;
			}
		}
	};

	while (continued) {
		continued = parseFrame();
		if (continued && used === 0) continue;
		emitSync(used !== 0);
		emitFrame();
		used = 0;
	}
	tokens.push({ tag: TAG_EOF, encoding: bytesOf([0]) });
	if (options.lz) applyLz(tokens, options.multi, options.bankswitch, firstBank + 1);
	else if (options.bankswitch) insertBanks(tokens, firstBank + 1);
	return tokens.filter((token): token is Token => token !== null);
}

function insertBanks(tokens: Token[], bankNumber: number): void {
	let bankSize = 0;
	for (let index = 0; index < tokens.length; index++) {
		const size = tokens[index]!.encoding.length;
		if (size + bankSize + 16 > BANK_LIMIT) {
			tokens.splice(index + 1, 0, {
				tag: TAG_BANKSWITCH,
				encoding: bytesOf([0x4f, bankNumber])
			});
			bankNumber += 1;
			bankSize = 0;
			index += 1;
			continue;
		}
		bankSize += size;
	}
}

function applyLz(
	tokens: Array<Token | null>,
	multi: boolean,
	bankswitch: boolean,
	bankNumber: number
): void {
	const history = new Map<string, { position: number; index: number }>();
	let bankSize = 0;
	let encodedPos = 0;
	let index = 0;
	while (index < tokens.length) {
		const token = tokens[index];
		if (!token) {
			index += 1;
			continue;
		}
		let size = token.encoding.length;
		let skip = 1;
		let matchCount = 0;
		let matchOffset = 65536;
		let matchLength = 0;
		if (bankswitch && size + bankSize + 16 > BANK_LIMIT) {
			tokens.splice(index + 1, 0, {
				tag: TAG_BANKSWITCH,
				encoding: bytesOf([0x4f, bankNumber])
			});
			bankNumber += 1;
			bankSize = 0;
			index += 1;
			size = 0;
			history.clear();
			encodedPos = 0;
		} else {
			const key = keyOf(token.encoding);
			const previous = history.get(key);
			if (!previous) {
				history.set(key, { position: encodedPos, index });
			} else {
				matchOffset = encodedPos - previous.position + 2;
				if (matchOffset > 65535) {
					history.set(key, { position: encodedPos, index });
				} else if (multi) {
					let current = index;
					let historic = previous.index;
					while (historic < index && current < tokens.length && matchCount < 32) {
						const historicToken = tokens[historic];
						const currentToken = tokens[current];
						if (!historicToken || !currentToken || historicToken.encoding.length < 4) break;
						if (keyOf(currentToken.encoding) !== keyOf(historicToken.encoding)) break;
						matchLength += historicToken.encoding.length;
						current += 1;
						historic += 1;
						matchCount += 1;
					}
				} else if (size > 2 && matchOffset < 16384) {
					token.encoding = bytesOf([0x80 | ((matchOffset >> 8) & 0x3f), matchOffset & 0xff]);
					token.tag = TAG_SINGLELZ;
					size = 2;
				}
			}
		}
		if (multi && matchCount === 1 && matchLength > 2 && matchOffset < 16384) {
			token.encoding = bytesOf([0x80 | ((matchOffset >> 8) & 0x3f), matchOffset & 0xff]);
			token.tag = TAG_SINGLELZ;
			size = 2;
		} else if (multi && matchLength > 3) {
			skip = matchCount;
			let packed = matchCount + 31;
			packed |= 0x40;
			packed = (packed << 8) | ((matchOffset >> 8) & 0xff);
			packed = (packed << 8) | (matchOffset & 0xff);
			token.encoding = bytesOf([(packed >> 16) & 0xff, (packed >> 8) & 0xff, packed & 0xff]);
			token.tag = 5;
			for (let blank = index + 1; blank < index + matchCount; blank++) tokens[blank] = null;
			size = 3;
		}
		encodedPos += size;
		bankSize += size;
		index += skip;
	}
}

export function packPsgBanks(
	data: Uint8Array,
	options: PsgPackOptions = spectrumPsgPackOptions,
	firstBank = 0
): Uint8Array[] {
	const tokens = packTokens(data, options, firstBank);
	const banks: Uint8Array[] = [];
	let current: number[] = [];
	for (const token of tokens) {
		for (const byte of token.encoding) current.push(byte);
		if (token.tag === TAG_BANKSWITCH) {
			banks.push(Uint8Array.from(current));
			current = [];
		}
	}
	if (current.length > 0) banks.push(Uint8Array.from(current));
	if (banks.length > HARDWARE_BANKS.length) {
		throw new Error(
			`Packed PSG needs ${banks.length} banks; a 128K tape holds ${HARDWARE_BANKS.length}`
		);
	}
	for (const bank of banks) {
		if (bank.length > 16384) throw new Error('Packed PSG bank exceeds 16KB');
	}
	return banks;
}

export function psgHardwareBank(index: number): number {
	const bank = HARDWARE_BANKS[index];
	if (bank === undefined) throw new Error(`PSG bank ${index} is outside the 128K map`);
	return bank;
}

interface PlayState {
	registers: Uint8Array;
	wait: number;
	offset: number;
	bank: number;
	repeat: number;
	resume: number;
}

function consume(state: PlayState, banks: readonly Uint8Array[]): boolean {
	const stream = banks[state.bank];
	if (!stream || state.offset >= stream.length) throw new Error('Packed PSG ended inside a frame');
	const byte = stream[state.offset]!;
	if (byte === 0) return true;
	state.offset += 1;
	if (byte & 0x80) {
		if (byte >= 0xc0) {
			writeRegisters(state, banks, byte);
			state.wait = 0;
			return false;
		}
		const distance = ((byte & 0x3f) << 8) | stream[state.offset]!;
		state.offset += 1;
		const saved = state.offset;
		state.offset = saved - distance;
		const marker = banks[state.bank]![state.offset]!;
		state.offset += 1;
		writeRegisters(state, banks, marker);
		state.offset = saved;
		state.wait = 0;
		return false;
	}
	if (byte >= 0x40) {
		const kind = byte & 0x3f;
		if (kind >= 32) {
			state.repeat = (kind - 31) & 0xff;
			const high = stream[state.offset]!;
			const low = stream[state.offset + 1]!;
			state.offset += 2;
			state.resume = state.offset;
			state.offset = state.resume - (((high << 8) | low) + 1);
			return consume(state, banks);
		}
		if (kind === 15) {
			state.bank = stream[state.offset]!;
			state.offset = 0;
			return consume(state, banks);
		}
		state.registers[kind] = stream[state.offset]!;
		state.offset += 1;
		state.wait = 0;
		return false;
	}
	state.wait = (byte - 1) & 0xff;
	return false;
}

function pullTag(state: PlayState, banks: readonly Uint8Array[]): boolean {
	const decremented = (state.repeat - 1) & 0xff;
	if ((decremented & 0x80) === 0) {
		state.repeat = decremented;
		if (decremented === 0) state.offset = state.resume;
	}
	return consume(state, banks);
}

function writeRegisters(state: PlayState, banks: readonly Uint8Array[], marker: number): void {
	const stream = banks[state.bank]!;
	const high = stream[state.offset]!;
	state.offset += 1;
	let lowBits = marker & 0x3f;
	let highBits = high;
	for (let index = 0; index < 6; index++) {
		if (lowBits & 1) {
			state.registers[index] = stream[state.offset]!;
			state.offset += 1;
		}
		lowBits >>= 1;
	}
	for (let index = 6; index < REGISTER_COUNT; index++) {
		if (highBits & 1) {
			state.registers[index] = stream[state.offset]!;
			state.offset += 1;
		}
		highBits >>= 1;
	}
}

function freshPlay(startBank: number): PlayState {
	const state: PlayState = {
		registers: new Uint8Array(REGISTER_COUNT),
		wait: 0,
		offset: 0,
		bank: startBank,
		repeat: 0,
		resume: 0
	};
	state.registers[13] = 0xff;
	return state;
}

function advance(state: PlayState, banks: readonly Uint8Array[]): boolean {
	state.wait = (state.wait - 1) & 0xff;
	if ((state.wait & 0x80) === 0) return false;
	return pullTag(state, banks);
}

export function playbackFrames(banks: readonly Uint8Array[], startBank = 0): number[][] {
	const state = freshPlay(startBank);
	const latched = new Uint8Array(REGISTER_COUNT);
	const frames: number[][] = [];
	if (advance(state, banks)) return frames;
	for (let guard = 0; guard < 200000; guard++) {
		latched.set(state.registers);
		if (state.registers[13] !== 0xff) latched[13] = state.registers[13]!;
		else latched[13] = frames.length > 0 ? frames[frames.length - 1]![13]! : 0;
		state.registers[13] = 0xff;
		frames.push([...latched]);
		if (advance(state, banks)) return frames;
	}
	throw new Error('Packed PSG did not end');
}

export interface PsgLoopPoint {
	wait: number;
	offset: number;
	bank: number;
	repeat: number;
	resume: number;
	registers: Uint8Array;
}

export function psgLoopPoint(banks: readonly Uint8Array[], frame: number, startBank = 0): PsgLoopPoint {
	const state = freshPlay(startBank);
	if (frame > 0) {
		if (advance(state, banks)) throw new Error('PSG loop frame is past the song');
		for (let produced = 1; produced < frame; produced++) {
			state.registers[13] = 0xff;
			if (advance(state, banks)) throw new Error('PSG loop frame is past the song');
		}
		state.registers[13] = 0xff;
	}
	return {
		wait: state.wait,
		offset: state.offset,
		bank: state.bank,
		repeat: state.repeat,
		resume: state.resume,
		registers: state.registers.slice(0, 13)
	};
}

export function registersAtLoop(banks: readonly Uint8Array[], frame: number, startBank = 0): Uint8Array {
	const point = psgLoopPoint(banks, frame, startBank);
	const state = freshPlay(startBank);
	state.wait = point.wait;
	state.offset = point.offset;
	state.bank = point.bank;
	state.repeat = point.repeat;
	state.resume = point.resume;
	state.registers.set(point.registers);
	if (advance(state, banks)) throw new Error('PSG loop frame is past the song');
	return state.registers;
}
