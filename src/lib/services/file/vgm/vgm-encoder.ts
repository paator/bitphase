export const VGM_VERSION_1_71 = 0x00000171;
export const VGM_HEADER_SIZE = 0x100;
export const VGM_DUAL_CHIP_CLOCK_BIT = 0x40000000;
export const VGM_CMD_WAIT = 0x61;
export const VGM_CMD_WAIT_735 = 0x62;
export const VGM_CMD_WAIT_882 = 0x63;
export const VGM_CMD_END = 0x66;
export const VGM_SAMPLE_RATE = 44100;

export type VgmHeaderChip = {
	clockOffset: number;
	clock: number;
	dual: boolean;
	bytes?: ReadonlyArray<readonly [offset: number, value: number]>;
};

export type VgmGd3Fields = {
	trackName?: string;
	gameName?: string;
	systemName?: string;
	author?: string;
	releaseDate?: string;
	converter?: string;
	notes?: string;
};

export type EncodeVgmOptions = {
	chips?: readonly VgmHeaderChip[];
	totalSamples: number;
	loopSamples?: number;
	loopDataOffset?: number;
	rateHz: number;
	commands: Uint8Array;
	gd3?: VgmGd3Fields;
};

function writeU32LE(view: DataView, offset: number, value: number): void {
	view.setUint32(offset, value >>> 0, true);
}

function encodeUtf16LeNullTerminated(text: string): number[] {
	const bytes: number[] = [];
	for (let i = 0; i < text.length; i++) {
		const code = text.charCodeAt(i);
		bytes.push(code & 0xff, (code >> 8) & 0xff);
	}
	bytes.push(0, 0);
	return bytes;
}

export function buildGd3Tag(fields: VgmGd3Fields = {}): Uint8Array {
	const strings = [
		fields.trackName ?? '',
		'',
		fields.gameName ?? '',
		'',
		fields.systemName ?? '',
		'',
		fields.author ?? '',
		'',
		fields.releaseDate ?? '',
		fields.converter ?? 'bitphase',
		fields.notes ?? ''
	];
	const payload: number[] = [];
	for (const value of strings) {
		payload.push(...encodeUtf16LeNullTerminated(value));
	}

	const tag = new Uint8Array(12 + payload.length);
	tag[0] = 0x47;
	tag[1] = 0x64;
	tag[2] = 0x33;
	tag[3] = 0x20;
	const view = new DataView(tag.buffer);
	writeU32LE(view, 4, 0x00000100);
	writeU32LE(view, 8, payload.length);
	tag.set(payload, 12);
	return tag;
}

export function samplesPerInterrupt(interruptFrequency: number): number {
	return Math.max(1, Math.round(VGM_SAMPLE_RATE / interruptFrequency));
}

export function appendWait(commands: number[], sampleWait: number): void {
	let remaining = sampleWait;
	while (remaining >= 882) {
		commands.push(VGM_CMD_WAIT_882);
		remaining -= 882;
	}
	while (remaining >= 735) {
		commands.push(VGM_CMD_WAIT_735);
		remaining -= 735;
	}
	if (remaining > 0) {
		commands.push(VGM_CMD_WAIT, remaining & 0xff, (remaining >> 8) & 0xff);
	}
}

const VGM_CMD_DATA_BLOCK = 0x67;
const VGM_DATA_BLOCK_COMPAT = 0x66;

export function appendDataBlock(
	commands: number[],
	dataType: number,
	payload: ArrayLike<number>
): void {
	const size = payload.length;
	commands.push(
		VGM_CMD_DATA_BLOCK,
		VGM_DATA_BLOCK_COMPAT,
		dataType,
		size & 0xff,
		(size >> 8) & 0xff,
		(size >> 16) & 0xff,
		(size >> 24) & 0xff
	);
	for (let i = 0; i < size; i++) {
		commands.push(payload[i]! & 0xff);
	}
}

function writeHeaderChip(view: DataView, bytes: Uint8Array, chip: VgmHeaderChip): void {
	if (!(chip.clock > 0)) return;
	const clock = (chip.clock >>> 0) | (chip.dual ? VGM_DUAL_CHIP_CLOCK_BIT : 0);
	writeU32LE(view, chip.clockOffset, clock);
	for (const [offset, value] of chip.bytes ?? []) {
		bytes[offset] = value & 0xff;
	}
}

export function encodeVgm(options: EncodeVgmOptions): ArrayBuffer {
	const gd3 = options.gd3 ? buildGd3Tag(options.gd3) : null;
	const commandBytes = options.commands;
	const endWithTerminator = new Uint8Array(commandBytes.length + 1);
	endWithTerminator.set(commandBytes, 0);
	endWithTerminator[commandBytes.length] = VGM_CMD_END;

	const dataStart = VGM_HEADER_SIZE;
	const gd3OffsetAbsolute = gd3 ? dataStart + endWithTerminator.length : 0;
	const eofAbsolute = gd3 ? gd3OffsetAbsolute + gd3.length : dataStart + endWithTerminator.length;

	const buffer = new ArrayBuffer(eofAbsolute);
	const view = new DataView(buffer);
	const bytes = new Uint8Array(buffer);

	bytes[0] = 0x56;
	bytes[1] = 0x67;
	bytes[2] = 0x6d;
	bytes[3] = 0x20;

	writeU32LE(view, 0x04, eofAbsolute - 0x04);
	writeU32LE(view, 0x08, VGM_VERSION_1_71);

	if (gd3) {
		writeU32LE(view, 0x14, gd3OffsetAbsolute - 0x14);
	}
	writeU32LE(view, 0x18, options.totalSamples >>> 0);

	if (options.loopDataOffset != null && options.loopSamples != null && options.loopSamples > 0) {
		writeU32LE(view, 0x1c, options.loopDataOffset - 0x1c);
		writeU32LE(view, 0x20, options.loopSamples >>> 0);
	}

	writeU32LE(view, 0x24, Math.round(options.rateHz) >>> 0);
	writeU32LE(view, 0x34, dataStart - 0x34);

	for (const chip of options.chips ?? []) {
		writeHeaderChip(view, bytes, chip);
	}

	bytes.set(endWithTerminator, dataStart);
	if (gd3) {
		bytes.set(gd3, gd3OffsetAbsolute);
	}

	return buffer;
}
