export type Size = 'b' | 'w' | 'l';

export type Ea =
	| { kind: 'dn'; n: number }
	| { kind: 'an'; n: number }
	| { kind: 'ind'; n: number }
	| { kind: 'post'; n: number }
	| { kind: 'pre'; n: number }
	| { kind: 'disp'; n: number; disp: number }
	| { kind: 'abs'; addr: number }
	| { kind: 'imm'; value: number }
	| { kind: 'pc'; label: string };

type Patch = { at: number; label: string };

const SIZE_CODE: Record<Size, number> = { b: 0, w: 1, l: 2 };
const MOVE_SIZE: Record<Size, number> = { b: 1, w: 3, l: 2 };

function checkReg(n: number): void {
	if (n < 0 || n > 7) {
		throw new Error(`68000 register ${n} is out of range`);
	}
}

function eaMode(ea: Ea): { mode: number; reg: number } {
	switch (ea.kind) {
		case 'dn':
			checkReg(ea.n);
			return { mode: 0, reg: ea.n };
		case 'an':
			checkReg(ea.n);
			return { mode: 1, reg: ea.n };
		case 'ind':
			checkReg(ea.n);
			return { mode: 2, reg: ea.n };
		case 'post':
			checkReg(ea.n);
			return { mode: 3, reg: ea.n };
		case 'pre':
			checkReg(ea.n);
			return { mode: 4, reg: ea.n };
		case 'disp':
			checkReg(ea.n);
			return { mode: 5, reg: ea.n };
		case 'abs':
			return { mode: 7, reg: 0 };
		case 'imm':
			return { mode: 7, reg: 4 };
		case 'pc':
			return { mode: 7, reg: 2 };
	}
}

export function reverseRegisterMask(mask: number): number {
	let reversed = 0;
	for (let bit = 0; bit < 16; bit++) {
		if (mask & (1 << bit)) {
			reversed |= 1 << (15 - bit);
		}
	}
	return reversed;
}

export function registerMask(d: number[], a: number[]): number {
	let mask = 0;
	for (const n of d) {
		checkReg(n);
		mask |= 1 << n;
	}
	for (const n of a) {
		checkReg(n);
		mask |= 1 << (8 + n);
	}
	return mask;
}

export class M68kAsm {
	private readonly bytes: number[] = [];
	private readonly labels = new Map<string, number>();
	private readonly patches: Patch[] = [];

	here(): number {
		return this.bytes.length;
	}

	label(name: string): void {
		if (this.labels.has(name)) {
			throw new Error(`duplicate label ${name}`);
		}
		this.labels.set(name, this.bytes.length);
	}

	even(): void {
		if (this.bytes.length & 1) {
			this.u8(0);
		}
	}

	u8(value: number): void {
		this.bytes.push(value & 0xff);
	}

	u16(value: number): void {
		this.u8(value >> 8);
		this.u8(value);
	}

	u32(value: number): void {
		this.u16(value >> 16);
		this.u16(value);
	}

	private wordOpcode(opcode: number): void {
		this.u16(opcode);
	}

	private disp16(label: string): void {
		this.patches.push({ at: this.bytes.length, label });
		this.u16(0);
	}

	private immExtension(size: Size, value: number): void {
		if (size === 'l') {
			this.u32(value);
			return;
		}
		this.u16(value);
	}

	private eaExtension(size: Size, ea: Ea): void {
		if (ea.kind === 'disp') {
			this.u16(ea.disp);
			return;
		}
		if (ea.kind === 'abs') {
			this.u16(ea.addr);
			return;
		}
		if (ea.kind === 'imm') {
			this.immExtension(size, ea.value);
			return;
		}
		if (ea.kind === 'pc') {
			this.disp16(ea.label);
		}
	}

	private encodeEa(ea: Ea): number {
		const bits = eaMode(ea);
		return (bits.mode << 3) | bits.reg;
	}

	dn(n: number): Ea {
		return { kind: 'dn', n };
	}

	an(n: number): Ea {
		return { kind: 'an', n };
	}

	ind(n: number): Ea {
		return { kind: 'ind', n };
	}

	post(n: number): Ea {
		return { kind: 'post', n };
	}

	pre(n: number): Ea {
		return { kind: 'pre', n };
	}

	disp(n: number, disp: number): Ea {
		return { kind: 'disp', n, disp };
	}

	abs(addr: number): Ea {
		return { kind: 'abs', addr };
	}

	imm(value: number): Ea {
		return { kind: 'imm', value };
	}

	pc(label: string): Ea {
		return { kind: 'pc', label };
	}

	rts(): void {
		this.wordOpcode(0x4e75);
	}

	rte(): void {
		this.wordOpcode(0x4e73);
	}

	bra(label: string): void {
		this.wordOpcode(0x6000);
		this.disp16(label);
	}

	bsr(label: string): void {
		this.wordOpcode(0x6100);
		this.disp16(label);
	}

	beq(label: string): void {
		this.wordOpcode(0x6700);
		this.disp16(label);
	}

	bne(label: string): void {
		this.wordOpcode(0x6600);
		this.disp16(label);
	}

	bcc(label: string): void {
		this.wordOpcode(0x6400);
		this.disp16(label);
	}

	bcs(label: string): void {
		this.wordOpcode(0x6500);
		this.disp16(label);
	}

	dbra(n: number, label: string): void {
		checkReg(n);
		this.wordOpcode(0x51c8 | n);
		this.disp16(label);
	}

	lea(ea: Ea, an: number): void {
		checkReg(an);
		const bits = eaMode(ea);
		this.wordOpcode(0x41c0 | (an << 9) | (bits.mode << 3) | bits.reg);
		this.eaExtension('l', ea);
	}

	move(size: Size, src: Ea, dst: Ea): void {
		if (dst.kind === 'an') {
			if (size === 'b') {
				throw new Error('MOVEA.B is illegal');
			}
			const bits = eaMode(src);
			const opcode = size === 'l' ? 0x2040 : 0x3040;
			this.wordOpcode(opcode | (dst.n << 9) | (bits.mode << 3) | bits.reg);
			this.eaExtension(size, src);
			return;
		}
		const source = eaMode(src);
		const dest = eaMode(dst);
		const opcode =
			(MOVE_SIZE[size] << 12) |
			(dest.reg << 9) |
			(dest.mode << 6) |
			(source.mode << 3) |
			source.reg;
		this.wordOpcode(opcode);
		this.eaExtension(size, src);
		this.eaExtension(size, dst);
	}

	moveq(value: number, n: number): void {
		checkReg(n);
		this.wordOpcode(0x7000 | (n << 9) | (value & 0xff));
	}

	moveFromSr(ea: Ea): void {
		this.wordOpcode(0x40c0 | this.encodeEa(ea));
		this.eaExtension('w', ea);
	}

	moveToSr(ea: Ea): void {
		this.wordOpcode(0x46c0 | this.encodeEa(ea));
		this.eaExtension('w', ea);
	}

	oriToSr(value: number): void {
		this.wordOpcode(0x007c);
		this.u16(value);
	}

	movemToMem(ea: Ea, d: number[], a: number[]): void {
		const bits = eaMode(ea);
		this.wordOpcode(0x48e0 | (bits.mode << 3) | bits.reg);
		const normal = registerMask(d, a);
		this.u16(ea.kind === 'pre' ? reverseRegisterMask(normal) : normal);
		this.eaExtension('l', ea);
	}

	movemToRegs(ea: Ea, d: number[], a: number[]): void {
		const bits = eaMode(ea);
		this.wordOpcode(0x4cc0 | (bits.mode << 3) | bits.reg);
		this.u16(registerMask(d, a));
		this.eaExtension('l', ea);
	}

	private sizeEa(base: number, size: Size, ea: Ea): void {
		this.wordOpcode(base | (SIZE_CODE[size] << 6) | this.encodeEa(ea));
		this.eaExtension(size, ea);
	}

	clr(size: Size, ea: Ea): void {
		this.sizeEa(0x4200, size, ea);
	}

	tst(size: Size, ea: Ea): void {
		this.sizeEa(0x4a00, size, ea);
	}

	private quick(sub: boolean, size: Size, value: number, ea: Ea): void {
		if (value < 1 || value > 8) {
			throw new Error(`ADDQ/SUBQ value ${value} is out of range`);
		}
		const data = value === 8 ? 0 : value;
		const bits = eaMode(ea);
		const opcode =
			0x5000 | (data << 9) | (sub ? 0x100 : 0) | (SIZE_CODE[size] << 6) | (bits.mode << 3) | bits.reg;
		this.wordOpcode(opcode);
		this.eaExtension(size, ea);
	}

	addq(size: Size, value: number, ea: Ea): void {
		this.quick(false, size, value, ea);
	}

	subq(size: Size, value: number, ea: Ea): void {
		this.quick(true, size, value, ea);
	}

	adda(size: 'w' | 'l', src: Ea, an: number): void {
		checkReg(an);
		const bits = eaMode(src);
		const opcode = (size === 'l' ? 0xd1c0 : 0xd0c0) | (an << 9) | (bits.mode << 3) | bits.reg;
		this.wordOpcode(opcode);
		this.eaExtension(size, src);
	}

	cmp(size: Size, ea: Ea, dn: number): void {
		checkReg(dn);
		const bits = eaMode(ea);
		this.wordOpcode(0xb000 | (dn << 9) | (SIZE_CODE[size] << 6) | (bits.mode << 3) | bits.reg);
		this.eaExtension(size, ea);
	}

	andi(size: Size, value: number, ea: Ea): void {
		this.wordOpcode(0x0200 | (SIZE_CODE[size] << 6) | this.encodeEa(ea));
		this.immExtension(size, value);
		this.eaExtension(size, ea);
	}

	orToDn(size: Size, src: Ea, dn: number): void {
		checkReg(dn);
		const bits = eaMode(src);
		this.wordOpcode(0x8000 | (dn << 9) | (SIZE_CODE[size] << 6) | (bits.mode << 3) | bits.reg);
		this.eaExtension(size, src);
	}

	private shift(left: boolean, size: Size, count: number, dn: number): void {
		checkReg(dn);
		if (count < 1 || count > 8) {
			throw new Error(`shift count ${count} is out of range`);
		}
		const encoded = count === 8 ? 0 : count;
		this.wordOpcode(
			0xe008 | (encoded << 9) | (left ? 0x100 : 0) | (SIZE_CODE[size] << 6) | dn
		);
	}

	lsl(size: Size, count: number, dn: number): void {
		this.shift(true, size, count, dn);
	}

	lsr(size: Size, count: number, dn: number): void {
		this.shift(false, size, count, dn);
	}

	btstImm(bit: number, target: Ea): void {
		if (target.kind !== 'dn') {
			throw new Error('immediate BTST only supports a data register');
		}
		this.wordOpcode(0x0800 | target.n);
		this.u16(bit);
	}

	btstDn(bitDn: number, target: Ea): void {
		checkReg(bitDn);
		const bits = eaMode(target);
		this.wordOpcode(0x0100 | (bitDn << 9) | (bits.mode << 3) | bits.reg);
		this.eaExtension('b', target);
	}

	bclrDn(bitDn: number, target: Ea): void {
		checkReg(bitDn);
		const bits = eaMode(target);
		this.wordOpcode(0x0180 | (bitDn << 9) | (bits.mode << 3) | bits.reg);
		this.eaExtension('b', target);
	}

	bsetImm(bit: number, target: Ea): void {
		const bits = eaMode(target);
		this.wordOpcode(0x08c0 | (bits.mode << 3) | bits.reg);
		this.u16(bit);
		this.eaExtension('b', target);
	}

	link(): Uint8Array {
		for (const patch of this.patches) {
			const target = this.labels.get(patch.label);
			if (target === undefined) {
				throw new Error(`missing label ${patch.label}`);
			}
			const disp = target - patch.at;
			if (disp < -32768 || disp > 32767) {
				throw new Error(`label ${patch.label} is out of 16-bit range`);
			}
			this.bytes[patch.at] = (disp >> 8) & 0xff;
			this.bytes[patch.at + 1] = disp & 0xff;
		}
		return Uint8Array.from(this.bytes);
	}

	labelOffset(name: string): number {
		const offset = this.labels.get(name);
		if (offset === undefined) {
			throw new Error(`missing label ${name}`);
		}
		return offset;
	}
}
