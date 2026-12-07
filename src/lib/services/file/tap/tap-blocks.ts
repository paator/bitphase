import { concatBytes } from './binary';

const HEADER_FLAG = 0x00;
const DATA_FLAG = 0xff;
const HEADER_LENGTH = 17;

function checksum(flag: number, payload: Uint8Array): number {
	let value = flag;
	for (const byte of payload) value ^= byte;
	return value & 0xff;
}

function tapeBlock(flag: number, payload: Uint8Array): Uint8Array {
	const block = new Uint8Array(2 + 1 + payload.length + 1);
	const length = payload.length + 2;
	block[0] = length & 0xff;
	block[1] = length >> 8;
	block[2] = flag;
	block.set(payload, 3);
	block[block.length - 1] = checksum(flag, payload);
	return block;
}

export function spectrumName(name: string): Uint8Array {
	const bytes = new Uint8Array(10);
	bytes.fill(0x20);
	const trimmed = name.slice(0, 10);
	for (let index = 0; index < trimmed.length; index++) {
		const code = trimmed.charCodeAt(index);
		bytes[index] = code >= 32 && code < 127 ? code : 0x20;
	}
	return bytes;
}

export function basicHeader(name: string, program: Uint8Array, autostartLine: number): Uint8Array {
	const payload = new Uint8Array(HEADER_LENGTH);
	payload[0] = 0;
	payload.set(spectrumName(name), 1);
	payload[11] = program.length & 0xff;
	payload[12] = program.length >> 8;
	payload[13] = autostartLine & 0xff;
	payload[14] = autostartLine >> 8;
	payload[15] = program.length & 0xff;
	payload[16] = program.length >> 8;
	return tapeBlock(HEADER_FLAG, payload);
}

export function dataBlock(payload: Uint8Array): Uint8Array {
	return tapeBlock(DATA_FLAG, payload);
}

export function headlessBlock(payload: Uint8Array): Uint8Array {
	return dataBlock(payload);
}

export function buildTap(blocks: readonly Uint8Array[]): Uint8Array {
	return concatBytes(blocks);
}
