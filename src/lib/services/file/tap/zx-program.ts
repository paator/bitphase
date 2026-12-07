import { decodeBase64 } from './binary';
import { tapLoaderBase64 } from './z80/player-bins';
import { basicHeader, buildTap, dataBlock, headlessBlock } from './tap-blocks';

export const LOADER_ORIGIN = 23760;
export const LOADER_TABLE_OFFSET = 64;
export const LOADER_ENTRY_PATCH = 62;
export const LOADER_SLOTS = 8;
export const CLEAR_ADDRESS = 24831;
const PROG = 23755;

export interface TapeChunk {
	page: number;
	address: number;
	data: Uint8Array;
}

const loaderImage = decodeBase64(tapLoaderBase64);

function word(value: number): number[] {
	return [value & 0xff, (value >> 8) & 0xff];
}

function basicLine(lineNumber: number, body: number[]): number[] {
	return [(lineNumber >> 8) & 0xff, lineNumber & 0xff, ...word(body.length), ...body];
}

function text(value: string): number[] {
	return [...value].map((character) => character.charCodeAt(0));
}

function val(value: string): number[] {
	return [0xb0, 0x22, ...text(value), 0x22];
}

function printLine(message: string): number[] {
	return [0xf5, 0x27, 0x22, ...text(message), 0x22, 0x0d];
}

function spectrumText(value: string): number[] {
	const bytes: number[] = [];
	for (const character of value) {
		const code = character.charCodeAt(0);
		if (code === 0x22) {
			bytes.push(0x22, 0x22);
			continue;
		}
		if (code >= 0x20 && code <= 0x7e) bytes.push(code);
	}
	return bytes;
}

function printMessage(message: string): number[] {
	const lines = message.split('\n');
	const body = [0xf5];
	lines.forEach((line, index) => {
		if (index > 0) body.push(0x27);
		body.push(0x22, ...spectrumText(line), 0x22);
	});
	return body;
}

const LOADER_CLS = [0xcd, 0x6b, 0x0d];

export function patchedLoader(chunks: readonly TapeChunk[], entry: number, keepText: boolean): Uint8Array {
	if (chunks.length > LOADER_SLOTS) {
		throw new Error(`TAP needs ${chunks.length} blocks; the loader holds ${LOADER_SLOTS}`);
	}
	const image = loaderImage.slice();
	if (image[LOADER_ENTRY_PATCH - 1] !== 0xc3) {
		throw new Error('TAP loader entry point moved');
	}
	image[LOADER_ENTRY_PATCH] = entry & 0xff;
	image[LOADER_ENTRY_PATCH + 1] = (entry >> 8) & 0xff;
	if (keepText) {
		const clear = image.indexOf(LOADER_CLS[0]!);
		const matches =
			clear >= 0 && image[clear + 1] === LOADER_CLS[1] && image[clear + 2] === LOADER_CLS[2];
		if (!matches) throw new Error('TAP loader clear-screen call moved');
		image[clear] = 0;
		image[clear + 1] = 0;
		image[clear + 2] = 0;
	}
	let offset = LOADER_TABLE_OFFSET;
	for (const chunk of chunks) {
		image[offset] = chunk.page;
		image[offset + 1] = chunk.address & 0xff;
		image[offset + 2] = chunk.address >> 8;
		image[offset + 3] = chunk.data.length & 0xff;
		image[offset + 4] = chunk.data.length >> 8;
		offset += 5;
	}
	image[offset] = 0xff;
	return image;
}

export function basicProgram(loader: Uint8Array, border: number, message = ''): Uint8Array {
	const lines = [
		basicLine(1, [0xea, ...loader, 0x0d]),
		basicLine(10, [
			0xfa,
			0xbe,
			...val('2899'),
			0xc9,
			...val('159'),
			0xcb,
			0xec,
			...val('100'),
			0x0d
		]),
		basicLine(20, [
			0xe7,
			...val(String(border & 7)),
			0x3a,
			0xda,
			...val('0'),
			0x3a,
			0xd9,
			...val('7'),
			0x3a,
			0xfd,
			...val(String(CLEAR_ADDRESS)),
			0x3a,
			0xfb,
			...(message ? [0x3a, ...printMessage(message)] : []),
			0x3a,
			0xf9,
			0xc0,
			...val(String(LOADER_ORIGIN)),
			0x0d
		]),
		basicLine(100, [
			0xe7,
			...val('2'),
			0x3a,
			0xda,
			...val('2'),
			0x3a,
			0xd9,
			...val('6'),
			0x3a,
			0xdc,
			...val('1'),
			0x3a,
			0xfb,
			0x0d
		]),
		basicLine(110, printLine(' Please ensure you are running')),
		basicLine(111, printLine(' this on ZX Spectrum 128')),
		basicLine(112, printLine(' with AY-3-8912 chip.')),
		basicLine(120, printLine(' If you are running this')),
		basicLine(121, printLine(' in an emulator, switch')),
		basicLine(122, printLine(' to ZX Spectrum 128')),
		basicLine(123, printLine(' in settings.')),
		basicLine(130, printLine(' If you are running this on a')),
		basicLine(131, printLine(' real hardware ZX Spectrum 48,')),
		basicLine(132, printLine(' what did you expect?')),
		basicLine(140, [0xe2, 0x0d])
	];
	const program = Uint8Array.from(lines.flat());
	if (PROG + program.length > CLEAR_ADDRESS - 256) {
		throw new Error(
			message
				? 'Screen message does not fit in the BASIC loader'
				: 'TAP BASIC loader collides with its stack'
		);
	}
	return program;
}

export function assembleTap(
	name: string,
	chunks: readonly TapeChunk[],
	entry: number,
	border: number,
	message = ''
): Uint8Array {
	const loader = patchedLoader(chunks, entry, message.length > 0);
	const program = basicProgram(loader, border, message);
	return buildTap([
		basicHeader(name, program, 10),
		dataBlock(program),
		...chunks.map((chunk) => headlessBlock(chunk.data))
	]);
}

export function noPage(): number {
	return 0xfe;
}
