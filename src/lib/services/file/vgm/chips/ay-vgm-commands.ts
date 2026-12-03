export const VGM_CMD_AY8910 = 0xa0;
export const VGM_AY_TYPE_AY8910 = 0x00;
export const VGM_AY_TYPE_YM2149 = 0x10;
export const VGM_HEADER_AY8910_CLOCK = 0x74;
export const VGM_HEADER_AY8910_TYPE = 0x78;

export function appendAyWrite(
	commands: number[],
	register: number,
	value: number,
	chipIndex: 0 | 1 = 0
): void {
	const addr = (register & 0x7f) | (chipIndex === 1 ? 0x80 : 0);
	commands.push(VGM_CMD_AY8910, addr, value & 0xff);
}

export function resolveVgmAyType(chipVariant: unknown, stMixing?: boolean): number {
	if (stMixing === true || chipVariant === 'YM') {
		return VGM_AY_TYPE_YM2149;
	}
	return VGM_AY_TYPE_AY8910;
}
