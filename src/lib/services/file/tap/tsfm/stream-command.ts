export const END_OF_FRAME = 0xff;

const JUMP = 0xfe;
export const JUMP_BYTES = 4;

const DELAY_WORD = 0xf8;
const DELAY_TWELVE_BITS = 0xd0;
const DELAY_SHORT = 0xc0;
const LONGEST_SHORT_DELAY = 16;

export const LONGEST_DELAY = 0xffff;

export interface StreamLocation {
	page: number;
	address: number;
}

export const STOPPED: StreamLocation = { page: 0, address: 0 };

export interface StreamCommand {
	code: number;
	operands: readonly number[];
	endFlag: number;
}

export function operandCommand(
	code: number,
	registers: readonly number[],
	values: ReadonlyMap<number, number>,
	endFlag = 0
): StreamCommand[] {
	const present = registers.filter((register) => values.has(register));
	if (present.length === 0) return [];
	const mask = registers.reduce(
		(bits, register, index) => (values.has(register) ? bits | (1 << index) : bits),
		0
	);
	return [
		{ code: code | mask, operands: present.map((register) => values.get(register)!), endFlag }
	];
}

export function frameBytes(commands: readonly StreamCommand[]): number[] {
	const last = commands.length - 1;
	const bytes = commands.flatMap(({ code, operands, endFlag }, index) => [
		index === last ? code | endFlag : code,
		...operands
	]);
	return commands[last]?.endFlag ? bytes : [...bytes, END_OF_FRAME];
}

export function delayBytes(frames: number): number[] {
	if (frames <= LONGEST_SHORT_DELAY) return [DELAY_SHORT + frames - 1];
	if (frames <= 0xfff) return [DELAY_TWELVE_BITS | (frames >> 8), frames & 0xff];
	return [DELAY_WORD, frames & 0xff, frames >> 8];
}

export function locationBytes({ page, address }: StreamLocation): number[] {
	return [page, address & 0xff, address >> 8];
}

export function jumpBytes(target: StreamLocation): number[] {
	return [JUMP, ...locationBytes(target)];
}
