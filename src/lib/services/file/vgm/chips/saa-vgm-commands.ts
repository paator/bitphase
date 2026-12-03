export const VGM_CMD_SAA1099 = 0xbd;
export const VGM_HEADER_SAA1099_CLOCK = 0xc8;

export function appendSaaWrite(
	commands: number[],
	register: number,
	value: number,
	chipIndex: 0 | 1 = 0
): void {
	const addr = (register & 0x1f) | (chipIndex === 1 ? 0x80 : 0);
	commands.push(VGM_CMD_SAA1099, addr, value & 0xff);
}
