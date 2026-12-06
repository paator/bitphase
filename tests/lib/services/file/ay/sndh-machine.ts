type Size = 'b' | 'w' | 'l';

type Flags = { c: boolean; v: boolean; z: boolean; n: boolean; x: boolean };

function sizeBytes(size: Size): number {
	return size === 'b' ? 1 : size === 'w' ? 2 : 4;
}

function sizeMask(size: Size): number {
	return size === 'b' ? 0xff : size === 'w' ? 0xffff : 0xffffffff;
}

function sizeSign(size: Size): number {
	return size === 'b' ? 0x80 : size === 'w' ? 0x8000 : 0x80000000;
}

function sign16(value: number): number {
	const word = value & 0xffff;
	return (word & 0x8000 ? word | 0xffff0000 : word) >>> 0;
}

function sign8(value: number): number {
	const byte = value & 0xff;
	return byte & 0x80 ? byte - 0x100 : byte;
}

export class SndhMachine {
	readonly ym = new Uint8Array(16);
	readonly writes: Array<{ register: number; value: number }> = [];
	private readonly ram: Uint8Array;
	private readonly mfp = new Uint8Array(0x40);
	private readonly d = new Uint32Array(8);
	private readonly a = new Uint32Array(8);
	private pc = 0;
	private sr = 0x2300;
	private readonly flags: Flags = { c: false, v: false, z: false, n: false, x: false };
	private ymSelect = 0;
	private readonly trace: number[] = [];

	constructor(image: Uint8Array, loadAddress = 0x10000) {
		this.ram = new Uint8Array(0x80000);
		this.ram.set(image, loadAddress);
		this.a[7] = 0x70000;
	}

	read8(address: number): number {
		const addr = address >>> 0;
		if (addr >= 0xfffffa00 && addr < 0xfffffa40) {
			return this.mfp[addr - 0xfffffa00] ?? 0;
		}
		if (addr === 0xffff8800 || addr === 0xffff8801) {
			return this.ymSelect;
		}
		if (addr === 0xffff8802 || addr === 0xffff8803) {
			return this.ym[this.ymSelect] ?? 0;
		}
		if (addr >= this.ram.length) {
			throw new Error(`read $${addr.toString(16)}`);
		}
		return this.ram[addr] ?? 0;
	}

	write8(address: number, value: number): void {
		const addr = address >>> 0;
		const byte = value & 0xff;
		if (addr >= 0xfffffa00 && addr < 0xfffffa40) {
			this.mfp[addr - 0xfffffa00] = byte;
			return;
		}
		if (addr === 0xffff8800 || addr === 0xffff8801) {
			this.ymSelect = byte & 0x0f;
			return;
		}
		if (addr === 0xffff8802 || addr === 0xffff8803) {
			this.ym[this.ymSelect] = byte;
			this.writes.push({ register: this.ymSelect, value: byte });
			return;
		}
		if (addr >= this.ram.length) {
			throw new Error(`write $${addr.toString(16)}`);
		}
		this.ram[addr] = byte;
	}

	mfpByte(address: number): number {
		return this.mfp[(address & 0xffff) - 0xfa00] ?? 0;
	}

	setMfpByte(address: number, value: number): void {
		this.mfp[(address & 0xffff) - 0xfa00] = value & 0xff;
	}

	jsr(address: number): void {
		const halt = 0x8;
		this.push32(halt);
		this.pc = address >>> 0;
		this.run(halt);
	}

	interrupt(vector: number): void {
		const ret = this.pc >>> 0;
		this.push32(ret);
		this.push16(this.sr);
		this.sr = (this.sr & 0xff) | 0x2600;
		this.pullFlags();
		this.pc = this.read32(vector);
		this.run(ret);
	}

	private run(halt: number): void {
		let steps = 0;
		while (this.pc !== halt) {
			if (steps++ > 250000) {
				throw new Error(`runaway at $${this.pc.toString(16)} trace ${this.traceText()}`);
			}
			this.step();
		}
	}

	private step(): void {
		if (this.pc & 1) {
			throw new Error(`odd pc $${this.pc.toString(16)}`);
		}
		const opPc = this.pc;
		let op: number;
		try {
			op = this.read16(this.pc);
		} catch (error) {
			const message = error instanceof Error ? error.message : String(error);
			throw new Error(`${message} trace ${this.traceText()}`);
		}
		this.pc = (this.pc + 2) >>> 0;
		this.trace.push(opPc);
		if (this.trace.length > 24) {
			this.trace.shift();
		}
		try {
			this.execute(op);
		} catch (error) {
			const message = error instanceof Error ? error.message : String(error);
			throw new Error(`${message} at $${opPc.toString(16)} opcode $${op.toString(16)} ${this.traceText()}`);
		}
	}

	private traceText(): string {
		return this.trace.map((pc) => pc.toString(16)).join(' ');
	}

	private execute(op: number): void {
		if (op === 0x4e75) {
			this.pc = this.pop32();
			return;
		}
		if (op === 0x4e73) {
			this.sr = this.pop16();
			this.pullFlags();
			this.pc = this.pop32();
			return;
		}
		if (op === 0x007c) {
			this.sr |= this.read16(this.pc);
			this.pc = (this.pc + 2) >>> 0;
			this.pullFlags();
			return;
		}
		if ((op & 0xf100) === 0x7000) {
			const reg = (op >> 9) & 7;
			const value = sign8(op);
			this.d[reg] = value >>> 0;
			this.setLogicFlags(value >>> 0, 'l');
			return;
		}
		if ((op & 0xf000) === 0x6000) {
			this.branch(op);
			return;
		}
		if ((op & 0xf0f8) === 0x50c8) {
			this.dbcc(op);
			return;
		}
		if ((op & 0xf000) === 0x5000) {
			this.quick(op);
			return;
		}
		if ((op & 0xf1c0) === 0x41c0) {
			const an = (op >> 9) & 7;
			this.a[an] = this.controlAddress(op & 0x3f);
			return;
		}
		if ((op & 0xffc0) === 0x48c0) {
			this.movem(op, true);
			return;
		}
		if ((op & 0xffc0) === 0x4cc0) {
			this.movem(op, false);
			return;
		}
		if ((op & 0xffc0) === 0x40c0) {
			this.storeEa(op & 0x3f, 'w', this.sr & 0xffff);
			return;
		}
		if ((op & 0xffc0) === 0x46c0) {
			this.sr = this.readEa(op & 0x3f, 'w') & 0xffff;
			this.pullFlags();
			return;
		}
		if ((op & 0xffc0) === 0x4200 || (op & 0xffc0) === 0x4240 || (op & 0xffc0) === 0x4280) {
			const size = this.sizeFromBits((op >> 6) & 3);
			this.storeEa(op & 0x3f, size, 0);
			this.setLogicFlags(0, size);
			return;
		}
		if ((op & 0xffc0) === 0x4a00 || (op & 0xffc0) === 0x4a40 || (op & 0xffc0) === 0x4a80) {
			const size = this.sizeFromBits((op >> 6) & 3);
			const value = this.readEa(op & 0x3f, size);
			this.setLogicFlags(value, size);
			return;
		}
		if ((op & 0xffc0) === 0x0200 || (op & 0xffc0) === 0x0240 || (op & 0xffc0) === 0x0280) {
			this.andi(op);
			return;
		}
		if ((op & 0xffc0) === 0x0800 || (op & 0xffc0) === 0x0880 || (op & 0xffc0) === 0x08c0) {
			this.bitImm(op);
			return;
		}
		if ((op & 0xf1c0) === 0x0100 || (op & 0xf1c0) === 0x0180) {
			this.bitReg(op);
			return;
		}
		if ((op & 0xf000) === 0x8000 && (op & 0x01c0) <= 0x80) {
			this.orToDn(op);
			return;
		}
		if ((op & 0xf000) === 0xb000 && ((op >> 6) & 7) <= 2) {
			this.compare(op);
			return;
		}
		if ((op & 0xf000) === 0xd000 && ((op >> 6) & 7) === 3) {
			this.adda(op, 'w');
			return;
		}
		if ((op & 0xf000) === 0xd000 && ((op >> 6) & 7) === 7) {
			this.adda(op, 'l');
			return;
		}
		if ((op & 0xf038) === 0xe008 && ((op >> 6) & 3) !== 3) {
			this.shift(op);
			return;
		}
		if ((op & 0xc000) === 0 && ((op >> 12) & 3) !== 0) {
			this.move(op);
			return;
		}
		throw new Error('unknown opcode');
	}

	private branch(op: number): void {
		const cond = (op >> 8) & 0xf;
		let disp: number;
		const dispAddr = this.pc;
		if ((op & 0xff) === 0) {
			disp = sign16(this.read16(this.pc));
			this.pc = (this.pc + 2) >>> 0;
		} else if ((op & 0xff) === 0xff) {
			throw new Error('long branch');
		} else {
			disp = sign8(op);
		}
		if (cond === 0 || cond === 1 || this.condition(cond)) {
			const target = (dispAddr + disp) >>> 0;
			if (cond === 1) {
				this.push32(this.pc);
			}
			this.pc = target;
		}
	}

	private dbcc(op: number): void {
		const cond = (op >> 8) & 0xf;
		const reg = op & 7;
		const dispAddr = this.pc;
		const disp = sign16(this.read16(this.pc));
		this.pc = (this.pc + 2) >>> 0;
		if (this.condition(cond)) {
			return;
		}
		const next = ((this.d[reg]! & 0xffff) - 1) & 0xffff;
		this.d[reg] = ((this.d[reg]! & 0xffff0000) | next) >>> 0;
		if (next !== 0xffff) {
			this.pc = (dispAddr + disp) >>> 0;
		}
	}

	private condition(cond: number): boolean {
		const { c, v, z, n } = this.flags;
		switch (cond) {
			case 0:
				return true;
			case 1:
				return false;
			case 2:
				return !c && !z;
			case 3:
				return c || z;
			case 4:
				return !c;
			case 5:
				return c;
			case 6:
				return !z;
			case 7:
				return z;
			case 8:
				return !v;
			case 9:
				return v;
			case 10:
				return !n;
			case 11:
				return n;
			case 12:
				return n === v;
			case 13:
				return n !== v;
			case 14:
				return n === v && !z;
			default:
				return n !== v || z;
		}
	}

	private quick(op: number): void {
		const data = (op >> 9) & 7;
		const amount = data === 0 ? 8 : data;
		const sub = (op & 0x100) !== 0;
		const sizeCode = (op >> 6) & 3;
		if (sizeCode === 3) {
			throw new Error('Scc');
		}
		const size = this.sizeFromBits(sizeCode);
		const mode = (op >> 3) & 7;
		const reg = op & 7;
		if (mode === 1) {
			const current = this.a[reg]!;
			const delta = sub ? -amount : amount;
			this.a[reg] = (current + delta) >>> 0;
			return;
		}
		const value = this.readEa(op & 0x3f, size);
		const result = sub ? value - amount : value + amount;
		this.writeResult(op & 0x3f, size, result);
		this.setAddFlags(value, amount, result, size, sub);
	}

	private move(op: number): void {
		const sizeCode = (op >> 12) & 3;
		const size: Size = sizeCode === 1 ? 'b' : sizeCode === 3 ? 'w' : 'l';
		const destReg = (op >> 9) & 7;
		const destMode = (op >> 6) & 7;
		const src = op & 0x3f;
		let value = this.readEa(src, size);
		if (((src >> 3) & 7) === 1 && size === 'w') {
			value = sign16(value);
		}
		if (destMode === 1) {
			this.a[destReg] = (size === 'w' ? sign16(value) : value) >>> 0;
			return;
		}
		this.storeMode(destMode, destReg, size, value);
		this.setLogicFlags(value, size);
	}

	private compare(op: number): void {
		const size = this.sizeFromBits((op >> 6) & 3);
		const dn = (op >> 9) & 7;
		const right = this.readEa(op & 0x3f, size) & sizeMask(size);
		const left = this.d[dn]! & sizeMask(size);
		const result = (left - right) & sizeMask(size);
		const sign = sizeSign(size);
		this.flags.z = result === 0;
		this.flags.n = (result & sign) !== 0;
		this.flags.c = right > left;
		this.flags.x = this.flags.c;
		const leftSign = (left & sign) !== 0;
		const rightSign = (right & sign) !== 0;
		const resultSign = (result & sign) !== 0;
		this.flags.v = leftSign !== rightSign && leftSign !== resultSign;
		this.pushFlags();
	}

	private adda(op: number, size: 'w' | 'l'): void {
		const an = (op >> 9) & 7;
		let value = this.readEa(op & 0x3f, size);
		if (size === 'w') {
			value = sign16(value);
		}
		this.a[an] = (this.a[an]! + value) >>> 0;
	}

	private andi(op: number): void {
		const size = this.sizeFromBits((op >> 6) & 3);
		const immediate = this.readImmediate(size);
		const value = this.readEa(op & 0x3f, size);
		const result = value & immediate;
		this.writeResult(op & 0x3f, size, result);
		this.setLogicFlags(result, size);
	}

	private orToDn(op: number): void {
		const size = this.sizeFromBits((op >> 6) & 3);
		const dn = (op >> 9) & 7;
		const value = this.readEa(op & 0x3f, size) & sizeMask(size);
		const result = (this.d[dn]! & sizeMask(size)) | value;
		this.d[dn] = this.merge(this.d[dn]!, size, result);
		this.setLogicFlags(result, size);
	}

	private shift(op: number): void {
		const countBits = (op >> 9) & 7;
		const count = countBits === 0 ? 8 : countBits;
		const left = (op & 0x100) !== 0;
		const size = this.sizeFromBits((op >> 6) & 3);
		const reg = op & 7;
		const mask = sizeMask(size);
		let value = this.d[reg]! & mask;
		let carry = false;
		for (let step = 0; step < count; step++) {
			if (left) {
				carry = (value & sizeSign(size)) !== 0;
				value = (value << 1) & mask;
			} else {
				carry = (value & 1) !== 0;
				value = (value >>> 1) & mask;
			}
		}
		this.d[reg] = this.merge(this.d[reg]!, size, value);
		this.flags.c = carry;
		this.flags.x = carry;
		this.flags.v = false;
		this.flags.z = value === 0;
		this.flags.n = (value & sizeSign(size)) !== 0;
		this.pushFlags();
	}

	private bitImm(op: number): void {
		const bit = this.read16(this.pc) & 0xffff;
		this.pc = (this.pc + 2) >>> 0;
		const kind = (op >> 6) & 3;
		this.applyBit(op & 0x3f, bit, kind);
	}

	private bitReg(op: number): void {
		const dn = (op >> 9) & 7;
		const kind = ((op >> 6) & 3) === 0 ? 0 : 2;
		this.applyBit(op & 0x3f, this.d[dn]!, kind);
	}

	private applyBit(ea: number, bit: number, kind: number): void {
		const mode = (ea >> 3) & 7;
		const reg = ea & 7;
		if (mode === 0) {
			const mask = 1 << (bit % 32);
			const value = this.d[reg]!;
			this.flags.z = (value & mask) === 0;
			this.pushFlags();
			if (kind === 3) {
				this.d[reg] = (value | mask) >>> 0;
			} else if (kind !== 0) {
				this.d[reg] = (value & ~mask) >>> 0;
			}
			return;
		}
		const address = this.addressOf(mode, reg, 'b');
		const value = this.read8(address);
		const mask = 1 << (bit % 8);
		this.flags.z = (value & mask) === 0;
		this.pushFlags();
		if (kind === 0) {
			return;
		}
		this.write8(address, kind === 3 ? value | mask : value & ~mask);
	}

	private movem(op: number, toMemory: boolean): void {
		const mask = this.read16(this.pc);
		this.pc = (this.pc + 2) >>> 0;
		const mode = (op >> 3) & 7;
		const reg = op & 7;
		const predec = mode === 4;
		if (toMemory) {
			let address = predec ? this.a[reg]! : this.controlAddress(op & 0x3f);
			for (let bit = 0; bit < 16; bit++) {
				if ((mask & (1 << bit)) === 0) {
					continue;
				}
				const index = predec ? 15 - bit : bit;
				const value = index < 8 ? this.d[index]! : this.a[index - 8]!;
				if (predec) {
					address = (address - 4) >>> 0;
					this.write32(address, value);
				} else {
					this.write32(address, value);
					address = (address + 4) >>> 0;
				}
			}
			if (predec) {
				this.a[reg] = address;
			} else if (mode === 3) {
				this.a[reg] = address;
			}
			return;
		}
		let address = this.controlAddress(op & 0x3f);
		for (let bit = 0; bit < 16; bit++) {
			if ((mask & (1 << bit)) === 0) {
				continue;
			}
			const value = this.read32(address);
			address = (address + 4) >>> 0;
			if (bit < 8) {
				this.d[bit] = value;
			} else {
				this.a[bit - 8] = value;
			}
		}
		if (mode === 3) {
			this.a[reg] = address;
		}
	}

	private controlAddress(ea: number): number {
		const mode = (ea >> 3) & 7;
		const reg = ea & 7;
		if (mode === 2 || mode === 3 || mode === 4) {
			return this.a[reg]!;
		}
		if (mode === 5) {
			const dispAddr = this.pc;
			const disp = sign16(this.read16(dispAddr));
			this.pc = (this.pc + 2) >>> 0;
			return (this.a[reg]! + disp) >>> 0;
		}
		if (mode === 7 && reg === 0) {
			const word = this.read16(this.pc);
			this.pc = (this.pc + 2) >>> 0;
			return sign16(word);
		}
		if (mode === 7 && reg === 1) {
			const value = this.read32(this.pc);
			this.pc = (this.pc + 4) >>> 0;
			return value;
		}
		if (mode === 7 && reg === 2) {
			const dispAddr = this.pc;
			const disp = sign16(this.read16(dispAddr));
			this.pc = (this.pc + 2) >>> 0;
			return (dispAddr + disp) >>> 0;
		}
		throw new Error(`control ea ${ea.toString(16)}`);
	}

	private readEa(ea: number, size: Size): number {
		const mode = (ea >> 3) & 7;
		const reg = ea & 7;
		if (mode === 0) {
			return this.d[reg]! & sizeMask(size);
		}
		if (mode === 1) {
			return size === 'w' ? this.a[reg]! & 0xffff : this.a[reg]!;
		}
		if (mode === 7 && reg === 4) {
			return this.readImmediate(size);
		}
		const address = this.addressOf(mode, reg, size);
		return this.readSized(address, size);
	}

	private storeEa(ea: number, size: Size, value: number): void {
		this.storeMode((ea >> 3) & 7, ea & 7, size, value);
	}

	private writeResult(ea: number, size: Size, value: number): void {
		const mode = (ea >> 3) & 7;
		if (mode === 0 || mode === 1 || mode === 3 || mode === 4 || mode === 7) {
			this.storeEa(ea, size, value);
			return;
		}
		this.storeEa(ea, size, value);
	}

	private storeMode(mode: number, reg: number, size: Size, value: number): void {
		if (mode === 0) {
			this.d[reg] = this.merge(this.d[reg]!, size, value);
			return;
		}
		if (mode === 1) {
			this.a[reg] = (size === 'w' ? sign16(value) : value) >>> 0;
			return;
		}
		if (mode === 7 && reg === 4) {
			throw new Error('store to immediate');
		}
		const address = this.addressOf(mode, reg, size);
		this.writeSized(address, size, value);
	}

	private addressOf(mode: number, reg: number, size: Size): number {
		const step = reg === 7 && size === 'b' ? 2 : sizeBytes(size);
		if (mode === 2) {
			return this.a[reg]!;
		}
		if (mode === 3) {
			const address = this.a[reg]!;
			this.a[reg] = (address + step) >>> 0;
			return address;
		}
		if (mode === 4) {
			const address = (this.a[reg]! - step) >>> 0;
			this.a[reg] = address;
			return address;
		}
		if (mode === 5 || mode === 7) {
			return this.controlAddress((mode << 3) | reg);
		}
		throw new Error(`ea mode ${mode}`);
	}

	private readImmediate(size: Size): number {
		if (size === 'l') {
			const value = this.read32(this.pc);
			this.pc = (this.pc + 4) >>> 0;
			return value;
		}
		const value = this.read16(this.pc);
		this.pc = (this.pc + 2) >>> 0;
		return size === 'b' ? value & 0xff : value;
	}

	private sizeFromBits(bits: number): Size {
		if (bits === 0) return 'b';
		if (bits === 1) return 'w';
		if (bits === 2) return 'l';
		throw new Error(`size ${bits}`);
	}

	private merge(current: number, size: Size, value: number): number {
		if (size === 'l') return value >>> 0;
		if (size === 'w') return ((current & 0xffff0000) | (value & 0xffff)) >>> 0;
		return ((current & 0xffffff00) | (value & 0xff)) >>> 0;
	}

	private setLogicFlags(value: number, size: Size): void {
		const masked = value & sizeMask(size);
		this.flags.v = false;
		this.flags.c = false;
		this.flags.z = masked === 0;
		this.flags.n = (masked & sizeSign(size)) !== 0;
		this.pushFlags();
	}

	private setAddFlags(left: number, right: number, result: number, size: Size, sub: boolean): void {
		const mask = sizeMask(size);
		const sign = sizeSign(size);
		const a = left & mask;
		const b = right & mask;
		const r = result & mask;
		this.flags.z = r === 0;
		this.flags.n = (r & sign) !== 0;
		this.flags.c = sub ? b > a : a + b > mask;
		this.flags.x = this.flags.c;
		const as = (a & sign) !== 0;
		const bs = (b & sign) !== 0;
		const rs = (r & sign) !== 0;
		this.flags.v = sub ? as !== bs && as !== rs : as === bs && as !== rs;
		this.pushFlags();
	}

	private pushFlags(): void {
		let low = this.sr & ~0x1f;
		if (this.flags.c) low |= 1;
		if (this.flags.v) low |= 2;
		if (this.flags.z) low |= 4;
		if (this.flags.n) low |= 8;
		if (this.flags.x) low |= 16;
		this.sr = low >>> 0;
	}

	private pullFlags(): void {
		this.flags.c = (this.sr & 1) !== 0;
		this.flags.v = (this.sr & 2) !== 0;
		this.flags.z = (this.sr & 4) !== 0;
		this.flags.n = (this.sr & 8) !== 0;
		this.flags.x = (this.sr & 16) !== 0;
	}

	private readSized(address: number, size: Size): number {
		if (size === 'b') return this.read8(address);
		if (size === 'w') return this.read16(address);
		return this.read32(address);
	}

	private writeSized(address: number, size: Size, value: number): void {
		if (size === 'b') {
			this.write8(address, value);
			return;
		}
		if (size === 'w') {
			this.write16(address, value);
			return;
		}
		this.write32(address, value);
	}

	private read16(address: number): number {
		if (address & 1) {
			throw new Error(`unaligned read16 $${address.toString(16)}`);
		}
		return ((this.read8(address) << 8) | this.read8(address + 1)) & 0xffff;
	}

	read32(address: number): number {
		return ((this.read16(address) << 16) | this.read16(address + 2)) >>> 0;
	}

	private write16(address: number, value: number): void {
		if (address & 1) {
			throw new Error(`unaligned write16 $${address.toString(16)}`);
		}
		this.write8(address, value >> 8);
		this.write8(address + 1, value);
	}

	write32(address: number, value: number): void {
		this.write16(address, value >>> 16);
		this.write16(address + 2, value);
	}

	private push16(value: number): void {
		this.a[7] = (this.a[7]! - 2) >>> 0;
		this.write16(this.a[7]!, value);
	}

	private push32(value: number): void {
		this.a[7] = (this.a[7]! - 4) >>> 0;
		this.write32(this.a[7]!, value);
	}

	private pop16(): number {
		const value = this.read16(this.a[7]!);
		this.a[7] = (this.a[7]! + 2) >>> 0;
		return value;
	}

	private pop32(): number {
		const value = this.read32(this.a[7]!);
		this.a[7] = (this.a[7]! + 4) >>> 0;
		return value;
	}
}
