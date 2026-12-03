import { appendDataBlock } from '../vgm-encoder';

export const VGM_CMD_NES_APU = 0xb4;
export const VGM_HEADER_NES_APU_CLOCK = 0x84;

const NES_STATUS_REGISTER = 0x15;
const NES_DPCM_ENABLE_BIT = 0x10;
const NES_DPCM_REGISTERS = [0x10, 0x11, 0x12, 0x13] as const;
const NES_LENGTH_REG_BY_ENABLE_BIT = [0x03, 0x07, 0x0b, 0x0f] as const;
const VGM_DATA_NES_APU_RAM = 0xc2;
const NES_DPCM_RAM_ORIGIN = 0xc000;

export function appendNesWrite(
	commands: number[],
	addressOffset: number,
	value: number,
	chipIndex: 0 | 1 = 0
): void {
	const addr = (addressOffset & 0x7f) | (chipIndex === 1 ? 0x80 : 0);
	commands.push(VGM_CMD_NES_APU, addr, value & 0xff);
}

export function appendNesRegisterDiffs(
	commands: number[],
	previous: number[],
	next: number[],
	chipIndex: 0 | 1 = 0,
	lengthReloads: readonly number[] = []
): void {
	const prevStatus = previous[NES_STATUS_REGISTER] ?? 0;
	const nextStatus = next[NES_STATUS_REGISTER] ?? 0;
	const newlyEnabledBits = nextStatus & ~prevStatus & 0x0f;

	if (prevStatus !== nextStatus) {
		appendNesWrite(commands, NES_STATUS_REGISTER, nextStatus, chipIndex);
		previous[NES_STATUS_REGISTER] = nextStatus;
	}

	const written = new Set<number>();
	const length = Math.min(previous.length, next.length, NES_STATUS_REGISTER);
	for (let i = 0; i < length; i++) {
		if ((next[i] ?? 0) < 0) continue;
		if (previous[i] !== next[i]) {
			appendNesWrite(commands, i, next[i]!, chipIndex);
			previous[i] = next[i]!;
			written.add(i);
		}
	}

	for (const register of lengthReloads) {
		if (written.has(register)) continue;
		const value = next[register];
		if (value == null || value < 0) continue;
		appendNesWrite(commands, register, value, chipIndex);
	}

	if (newlyEnabledBits === 0) {
		return;
	}

	for (let bit = 0; bit < NES_LENGTH_REG_BY_ENABLE_BIT.length; bit++) {
		if ((newlyEnabledBits & (1 << bit)) === 0) {
			continue;
		}
		const lengthReg = NES_LENGTH_REG_BY_ENABLE_BIT[bit]!;
		const value = next[lengthReg] ?? 0;
		appendNesWrite(commands, lengthReg, value, chipIndex);
		previous[lengthReg] = value;
	}
}

export function appendNesDpcmSample(
	commands: number[],
	bytes: Uint8Array,
	address = NES_DPCM_RAM_ORIGIN
): void {
	const payload = new Uint8Array(2 + bytes.length);
	payload[0] = address & 0xff;
	payload[1] = (address >> 8) & 0xff;
	payload.set(bytes, 2);
	appendDataBlock(commands, VGM_DATA_NES_APU_RAM, payload);
}

export function appendNesDpcmTrigger(
	commands: number[],
	previous: number[],
	next: number[],
	chipIndex: 0 | 1,
	bytes: Uint8Array | null
): void {
	if (bytes && bytes.length > 0) {
		appendNesDpcmSample(commands, bytes);
	}
	for (const register of NES_DPCM_REGISTERS) {
		const value = next[register];
		if (value == null || value < 0) continue;
		appendNesWrite(commands, register, value, chipIndex);
		previous[register] = value & 0xff;
	}
	const status = next[NES_STATUS_REGISTER] ?? 0;
	if (status < 0 || (status & NES_DPCM_ENABLE_BIT) === 0) return;
	const previousStatus = previous[NES_STATUS_REGISTER];
	if ((previousStatus ?? -1) >= 0 && (previousStatus! & NES_DPCM_ENABLE_BIT) !== 0) {
		appendNesWrite(commands, NES_STATUS_REGISTER, status & ~NES_DPCM_ENABLE_BIT, chipIndex);
		appendNesWrite(commands, NES_STATUS_REGISTER, status, chipIndex);
		previous[NES_STATUS_REGISTER] = status & 0xff;
	}
}
