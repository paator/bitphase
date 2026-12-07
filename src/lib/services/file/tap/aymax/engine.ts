import { decodeBase64 } from '../binary';
import { aymaxEngineRecords, type AymaxEngineRecord } from './engine-records';

export interface AymaxEngine {
	id: AymaxEngineRecord['id'];
	kernels: number;
	playerStart: number;
	programEnd: number;
	ramEnd: number;
	loopImm: number;
	loopReset: number;
	stopReset: number;
	packStart: number;
	packBankInit: number;
	borderOp: number;
	assetBank0: number;
	assetBank1: number;
	pageBase: number;
	image: Uint8Array;
}

const engines: AymaxEngine[] = aymaxEngineRecords.map((record) => {
	const image = decodeBase64(record.imageBase64);
	return { ...record, image };
});

export function selectAymaxEngine(kernelMask: number): AymaxEngine {
	const matches = engines
		.filter((engine) => (kernelMask & ~engine.kernels) === 0)
		.sort((left, right) => left.image.length - right.image.length);
	const engine = matches[0];
	if (!engine) throw new Error('No AYMax engine covers the timers in this track');
	return engine;
}

export function aymaxProgram(engine: AymaxEngine, options: AymaxPatch): Uint8Array {
	const image = engine.image.slice();
	if (!options.loop) writeWord(image, engine.loopImm, engine.stopReset);
	if (!options.noiseBorder) image[engine.borderOp - 0x8000] = 0xdb;
	const stub = startupStub(engine, options);
	if (engine.programEnd + stub.length > engine.ramEnd) {
		throw new Error('AYMax startup code does not fit after the engine');
	}
	const program = new Uint8Array(image.length + stub.length);
	program.set(image);
	program.set(stub, image.length);
	return program;
}

export interface AymaxPatch {
	packBank: number;
	packOffset: number;
	border: number;
	loop: boolean;
	noiseBorder: boolean;
	clearScreen: boolean;
}

function writeWord(image: Uint8Array, address: number, value: number): void {
	const offset = address - 0x8000;
	image[offset] = value & 0xff;
	image[offset + 1] = (value >> 8) & 0xff;
}

function startupStub(engine: AymaxEngine, options: AymaxPatch): Uint8Array {
	const bytes = [0xf3, 0x3e, options.border & 7, 0xd3, 0xfe];
	if (options.clearScreen) {
		bytes.push(0xaf, 0x21, 0x00, 0x40, 0x11, 0x01, 0x40, 0x01, 0xff, 0x1a, 0x77, 0xed, 0xb0);
	}
	const packPointer = (engine.pageBase + options.packOffset) & 0xffff;
	bytes.push(0x21, packPointer & 0xff, packPointer >> 8);
	bytes.push(0x22, engine.packStart & 0xff, engine.packStart >> 8);
	bytes.push(0x3e, 0x10 | (options.packBank & 0x0f));
	bytes.push(0x32, engine.packBankInit & 0xff, engine.packBankInit >> 8);
	bytes.push(0xc3, engine.playerStart & 0xff, engine.playerStart >> 8);
	return Uint8Array.from(bytes);
}

export function aymaxEntry(engine: AymaxEngine): number {
	return engine.programEnd;
}
