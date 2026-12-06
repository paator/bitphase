import { M68kAsm, type Ea } from './sndh-m68k';
import type { SndhTimerId } from './sndh-program';

const SAVED_D = [0, 1, 2, 3, 4, 5, 6];
const SAVED_A = [0, 1, 2, 3, 4];

const SLOT_TYPE = 2;
const SLOT_STEP = 4;
const SLOT_LENGTH = 8;
const SLOT_LOOP = 12;
const SLOT_PRESCALE = 16;
const SLOT_COUNT = 18;
const SLOT_REG = 20;
const SLOT_PROG = 24;

const YM_ADDR = 0xffff8800;
const YM_DATA = 0xffff8802;

type PlayerImage = {
	code: Uint8Array;
	init: number;
	exit: number;
	play: number;
};

function slotWords(asm: M68kAsm): void {
	for (let word = 0; word < 14; word++) {
		asm.u16(0);
	}
}

function saveSr(asm: M68kAsm): void {
	asm.moveFromSr(asm.pre(7));
	asm.oriToSr(0x0700);
}

function restoreSr(asm: M68kAsm): void {
	asm.moveToSr(asm.post(7));
}

function writeYm(asm: M68kAsm): void {
	asm.move('b', asm.dn(2), asm.abs(YM_ADDR));
	asm.move('b', asm.dn(1), asm.abs(YM_DATA));
}

function enableTimer(
	asm: M68kAsm,
	maskBit: number,
	mfpBit: number,
	ier: number,
	imr: number,
	vector: number,
	isr: string,
	skip: string
): void {
	asm.btstImm(maskBit, asm.dn(7));
	asm.beq(skip);
	asm.bsetImm(mfpBit, asm.abs(ier));
	asm.bsetImm(mfpBit, asm.abs(imr));
	asm.lea(asm.pc(isr), 1);
	asm.move('l', asm.an(1), asm.abs(vector));
	asm.label(skip);
}

function ackTimer(asm: M68kAsm, maskBit: number, hw: string, skip: string): void {
	asm.btstImm(maskBit, asm.dn(7));
	asm.beq(skip);
	asm.lea(asm.pc(hw), 1);
	asm.bsr('clear_service');
	asm.label(skip);
}

function assemblePlayer(): PlayerImage {
	const asm = new M68kAsm();
	const d = (n: number): Ea => asm.dn(n);
	const a = (n: number): Ea => asm.an(n);

	asm.label('init');
	saveSr(asm);
	asm.lea(asm.pc('saved'), 0);
	asm.move('l', asm.abs(0x110), asm.post(0));
	asm.move('l', asm.abs(0x120), asm.post(0));
	asm.move('l', asm.abs(0x134), asm.post(0));
	for (const addr of [0xfffffa07, 0xfffffa09, 0xfffffa13, 0xfffffa15, 0xfffffa19, 0xfffffa1b, 0xfffffa1d, 0xfffffa1f, 0xfffffa21, 0xfffffa25]) {
		asm.move('b', asm.abs(addr), asm.post(0));
	}
	asm.lea(asm.pc('state'), 0);
	asm.move('w', asm.imm(43), d(0));
	asm.label('clear_state');
	asm.clr('w', asm.post(0));
	asm.dbra(0, 'clear_state');
	asm.lea(asm.pc('song'), 3);
	asm.move('w', asm.disp(3, 4), d(7));
	enableTimer(asm, 0, 5, 0xfffffa07, 0xfffffa13, 0x134, 'isr_a', 'skip_a');
	enableTimer(asm, 1, 0, 0xfffffa07, 0xfffffa13, 0x120, 'isr_b', 'skip_b');
	enableTimer(asm, 2, 4, 0xfffffa09, 0xfffffa15, 0x110, 'isr_d', 'skip_d');
	restoreSr(asm);
	asm.rts();

	asm.label('exit');
	saveSr(asm);
	asm.lea(asm.pc('song'), 3);
	asm.move('w', asm.disp(3, 4), d(7));
	ackTimer(asm, 0, 'hw_a', 'exit_a');
	ackTimer(asm, 1, 'hw_b', 'exit_b');
	ackTimer(asm, 2, 'hw_d', 'exit_d');
	asm.lea(asm.pc('saved'), 0);
	asm.move('l', asm.post(0), asm.abs(0x110));
	asm.move('l', asm.post(0), asm.abs(0x120));
	asm.move('l', asm.post(0), asm.abs(0x134));
	for (const addr of [0xfffffa07, 0xfffffa09, 0xfffffa13, 0xfffffa15, 0xfffffa19, 0xfffffa1b, 0xfffffa1d, 0xfffffa1f, 0xfffffa21, 0xfffffa25]) {
		asm.move('b', asm.post(0), asm.abs(addr));
	}
	asm.bsr('silence');
	restoreSr(asm);
	asm.rts();

	asm.label('play');
	saveSr(asm);
	asm.movemToMem(asm.pre(7), SAVED_D, SAVED_A);
	asm.lea(asm.pc('state'), 2);
	asm.tst('w', asm.disp(2, 2));
	asm.bne('play_out');
	asm.lea(asm.pc('song'), 3);
	asm.clr('l', d(6));
	asm.move('w', asm.ind(2), d(6));
	asm.move('l', asm.disp(3, 8), d(0));
	asm.move('l', a(3), a(0));
	asm.adda('l', d(0), 0);
	asm.move('l', d(6), d(0));
	asm.lsl('l', 2, 0);
	asm.adda('l', d(0), 0);
	asm.move('l', asm.ind(0), d(0));
	asm.move('l', a(3), a(0));
	asm.adda('l', d(0), 0);
	asm.move('w', asm.ind(0), d(6));
	asm.lea(asm.disp(0, 2), 4);
	asm.move('l', a(4), a(1));
	asm.adda('w', d(6), 1);

	asm.label('stop_scan');
	asm.move('b', asm.ind(1), d(0));
	asm.beq('stops_done');
	asm.move('b', asm.disp(1, 1), d(1));
	asm.cmp('b', asm.imm(3), 1);
	asm.bne('stop_next');
	asm.move('l', a(0), asm.pre(7));
	asm.move('l', a(1), asm.pre(7));
	asm.move('l', a(3), asm.pre(7));
	asm.move('l', a(4), asm.pre(7));
	asm.bsr('select_hw');
	asm.bsr('stop_timer');
	asm.move('l', asm.post(7), a(4));
	asm.move('l', asm.post(7), a(3));
	asm.move('l', asm.post(7), a(1));
	asm.move('l', asm.post(7), a(0));
	asm.label('stop_next');
	asm.addq('l', 6, a(1));
	asm.bra('stop_scan');

	asm.label('stops_done');
	asm.label('foreground');
	asm.tst('w', d(6));
	asm.beq('foreground_done');
	asm.move('b', asm.post(4), d(2));
	asm.move('b', asm.post(4), d(1));
	writeYm(asm);
	asm.subq('w', 2, d(6));
	asm.bne('foreground');
	asm.label('foreground_done');
	asm.move('w', asm.ind(0), d(6));
	asm.lea(asm.disp(0, 2), 1);
	asm.adda('w', d(6), 1);

	asm.label('command_scan');
	asm.move('b', asm.ind(1), d(0));
	asm.beq('advance');
	asm.move('b', asm.disp(1, 1), d(1));
	asm.cmp('b', asm.imm(3), 1);
	asm.beq('command_next');
	asm.move('l', asm.disp(1, 2), d(3));
	asm.move('l', a(0), asm.pre(7));
	asm.move('l', a(1), asm.pre(7));
	asm.move('l', a(3), asm.pre(7));
	asm.move('w', d(1), asm.pre(7));
	asm.bsr('select_hw');
	asm.move('w', asm.post(7), d(1));
	asm.cmp('b', asm.imm(1), 1);
	asm.bne('play_modulate');
	asm.bsr('start_timer');
	asm.bra('command_pop');
	asm.label('play_modulate');
	asm.bsr('modulate_timer');
	asm.label('command_pop');
	asm.move('l', asm.post(7), a(3));
	asm.move('l', asm.post(7), a(1));
	asm.move('l', asm.post(7), a(0));
	asm.label('command_next');
	asm.addq('l', 6, a(1));
	asm.bra('command_scan');

	asm.label('advance');
	asm.lea(asm.pc('state'), 2);
	asm.move('w', asm.ind(2), d(0));
	asm.addq('w', 1, d(0));
	asm.lea(asm.pc('song'), 3);
	asm.cmp('w', asm.ind(3), 0);
	asm.bcs('store_frame');
	asm.move('w', asm.disp(3, 2), d(0));
	asm.cmp('w', asm.imm(0xffff), 0);
	asm.bne('store_frame');
	asm.move('w', asm.imm(1), asm.disp(2, 2));
	asm.bra('play_out');
	asm.label('store_frame');
	asm.move('w', d(0), asm.ind(2));
	asm.label('play_out');
	asm.movemToRegs(asm.post(7), SAVED_D, SAVED_A);
	restoreSr(asm);
	asm.rts();

	asm.label('isr_a');
	asm.movemToMem(asm.pre(7), SAVED_D, SAVED_A);
	asm.lea(asm.pc('slot_a'), 2);
	asm.lea(asm.pc('hw_a'), 1);
	asm.bsr('tick');
	asm.movemToRegs(asm.post(7), SAVED_D, SAVED_A);
	asm.rte();

	asm.label('isr_b');
	asm.movemToMem(asm.pre(7), SAVED_D, SAVED_A);
	asm.lea(asm.pc('slot_b'), 2);
	asm.lea(asm.pc('hw_b'), 1);
	asm.bsr('tick');
	asm.movemToRegs(asm.post(7), SAVED_D, SAVED_A);
	asm.rte();

	asm.label('isr_d');
	asm.movemToMem(asm.pre(7), SAVED_D, SAVED_A);
	asm.lea(asm.pc('slot_d'), 2);
	asm.lea(asm.pc('hw_d'), 1);
	asm.bsr('tick');
	asm.movemToRegs(asm.post(7), SAVED_D, SAVED_A);
	asm.rte();

	asm.label('tick');
	asm.tst('w', asm.ind(2));
	asm.beq('tick_eoi');
	asm.move('l', asm.disp(2, SLOT_STEP), d(0));
	asm.addq('l', 1, d(0));
	asm.move('l', asm.disp(2, SLOT_LENGTH), d(1));
	asm.cmp('l', d(1), 0);
	asm.bcs('tick_keep');
	asm.move('l', asm.disp(2, SLOT_LOOP), d(0));
	asm.cmp('l', d(1), 0);
	asm.bcc('tick_stop');
	asm.label('tick_keep');
	asm.move('l', d(0), asm.disp(2, SLOT_STEP));
	asm.tst('w', asm.disp(2, SLOT_TYPE));
	asm.bne('tick_sample');
	asm.move('l', asm.disp(2, SLOT_PROG), a(0));
	asm.lea(asm.disp(0, 8), 0);
	asm.move('l', d(0), d(5));
	asm.lsl('l', 4, 5);
	asm.adda('l', d(5), 0);
	asm.bsr('write_step');
	asm.bsr('arm_timer');
	asm.bra('tick_eoi');
	asm.label('tick_sample');
	asm.move('l', asm.disp(2, SLOT_PROG), a(0));
	asm.lea(asm.disp(0, 16), 0);
	asm.adda('l', d(0), 0);
	asm.move('b', asm.ind(0), d(1));
	asm.move('w', asm.disp(2, SLOT_REG), d(2));
	writeYm(asm);
	asm.move('w', asm.disp(2, SLOT_COUNT), d(3));
	asm.move('w', asm.disp(2, SLOT_PRESCALE), d(4));
	asm.bsr('arm_timer');
	asm.bra('tick_eoi');
	asm.label('tick_stop');
	asm.bsr('stop_timer');
	asm.label('tick_eoi');
	asm.bsr('clear_service');
	asm.rts();

	asm.label('start_timer');
	asm.move('w', asm.imm(1), asm.ind(2));
	asm.move('l', a(3), a(0));
	asm.adda('l', d(3), 0);
	asm.move('l', a(0), asm.disp(2, SLOT_PROG));
	asm.move('w', asm.ind(0), d(0));
	asm.move('w', d(0), asm.disp(2, SLOT_TYPE));
	asm.clr('l', asm.disp(2, SLOT_STEP));
	asm.tst('w', d(0));
	asm.bne('start_sample');
	asm.clr('l', d(0));
	asm.move('w', asm.disp(0, 2), d(0));
	asm.move('l', d(0), asm.disp(2, SLOT_LENGTH));
	asm.move('l', asm.disp(0, 4), d(0));
	asm.move('l', d(0), asm.disp(2, SLOT_LOOP));
	asm.lea(asm.disp(0, 8), 0);
	asm.bsr('write_step');
	asm.bsr('arm_timer');
	asm.rts();

	asm.label('start_sample');
	asm.move('w', asm.disp(0, 2), d(0));
	asm.move('w', d(0), asm.disp(2, SLOT_REG));
	asm.move('w', asm.disp(0, 4), d(0));
	asm.move('w', d(0), asm.disp(2, SLOT_COUNT));
	asm.move('w', asm.disp(0, 6), d(0));
	asm.move('w', d(0), asm.disp(2, SLOT_PRESCALE));
	asm.move('l', asm.disp(0, 8), d(0));
	asm.move('l', d(0), asm.disp(2, SLOT_LENGTH));
	asm.move('l', asm.disp(0, 12), d(0));
	asm.move('l', d(0), asm.disp(2, SLOT_LOOP));
	asm.move('b', asm.disp(0, 16), d(1));
	asm.move('w', asm.disp(2, SLOT_REG), d(2));
	writeYm(asm);
	asm.move('w', asm.disp(2, SLOT_COUNT), d(3));
	asm.move('w', asm.disp(2, SLOT_PRESCALE), d(4));
	asm.bsr('arm_timer');
	asm.rts();

	asm.label('modulate_timer');
	asm.move('w', asm.imm(1), asm.ind(2));
	asm.move('l', a(3), a(0));
	asm.adda('l', d(3), 0);
	asm.move('l', a(0), asm.disp(2, SLOT_PROG));
	asm.move('w', asm.ind(0), d(1));
	asm.move('w', d(1), asm.disp(2, SLOT_TYPE));
	asm.tst('w', d(1));
	asm.bne('mod_sample');
	asm.clr('l', d(1));
	asm.move('w', asm.disp(0, 2), d(1));
	asm.move('l', asm.disp(0, 4), d(5));
	asm.move('l', d(5), asm.disp(2, SLOT_LOOP));
	asm.move('l', asm.disp(2, SLOT_STEP), d(0));
	asm.bsr('clamp_step');
	asm.move('l', d(0), asm.disp(2, SLOT_STEP));
	asm.move('l', d(1), asm.disp(2, SLOT_LENGTH));
	asm.move('l', d(0), d(5));
	asm.lsl('l', 4, 5);
	asm.lea(asm.disp(0, 8), 0);
	asm.adda('l', d(5), 0);
	asm.bsr('write_step');
	asm.bsr('arm_timer');
	asm.rts();

	asm.label('mod_sample');
	asm.move('w', asm.disp(0, 2), d(5));
	asm.move('w', d(5), asm.disp(2, SLOT_REG));
	asm.move('w', asm.disp(0, 4), d(5));
	asm.move('w', d(5), asm.disp(2, SLOT_COUNT));
	asm.move('w', asm.disp(0, 6), d(5));
	asm.move('w', d(5), asm.disp(2, SLOT_PRESCALE));
	asm.move('l', asm.disp(0, 8), d(1));
	asm.move('l', asm.disp(0, 12), d(5));
	asm.move('l', d(5), asm.disp(2, SLOT_LOOP));
	asm.move('l', asm.disp(2, SLOT_STEP), d(0));
	asm.bsr('clamp_step');
	asm.move('l', d(0), asm.disp(2, SLOT_STEP));
	asm.move('l', d(1), asm.disp(2, SLOT_LENGTH));
	asm.lea(asm.disp(0, 16), 0);
	asm.adda('l', d(0), 0);
	asm.move('b', asm.ind(0), d(1));
	asm.move('w', asm.disp(2, SLOT_REG), d(2));
	writeYm(asm);
	asm.move('w', asm.disp(2, SLOT_COUNT), d(3));
	asm.move('w', asm.disp(2, SLOT_PRESCALE), d(4));
	asm.bsr('arm_timer');
	asm.rts();

	asm.label('clamp_step');
	asm.cmp('l', d(1), 0);
	asm.bcs('clamp_done');
	asm.move('l', asm.disp(2, SLOT_LOOP), d(0));
	asm.cmp('l', d(1), 0);
	asm.bcc('clamp_zero');
	asm.rts();
	asm.label('clamp_zero');
	asm.moveq(0, 0);
	asm.label('clamp_done');
	asm.rts();

	asm.label('write_step');
	asm.clr('l', d(3));
	asm.move('b', asm.ind(0), d(3));
	asm.move('w', d(3), asm.disp(2, SLOT_COUNT));
	asm.clr('l', d(4));
	asm.move('b', asm.disp(0, 1), d(4));
	asm.move('w', d(4), asm.disp(2, SLOT_PRESCALE));
	asm.clr('l', d(6));
	asm.move('b', asm.disp(0, 2), d(6));
	asm.lea(asm.disp(0, 4), 0);
	asm.tst('w', d(6));
	asm.beq('write_step_done');
	asm.label('write_pair');
	asm.move('b', asm.post(0), d(2));
	asm.move('b', asm.post(0), d(1));
	writeYm(asm);
	asm.subq('w', 1, d(6));
	asm.bne('write_pair');
	asm.label('write_step_done');
	asm.rts();

	asm.label('arm_timer');
	asm.move('w', asm.ind(1), a(0));
	asm.move('w', asm.disp(1, 2), a(4));
	asm.move('b', d(3), asm.ind(4));
	asm.tst('w', asm.disp(1, 8));
	asm.bne('arm_nibble');
	asm.move('b', d(4), asm.ind(0));
	asm.rts();
	asm.label('arm_nibble');
	asm.move('b', asm.ind(0), d(0));
	asm.andi('b', 0xf0, d(0));
	asm.orToDn('b', d(4), 0);
	asm.move('b', d(0), asm.ind(0));
	asm.rts();

	asm.label('stop_timer');
	asm.tst('w', asm.ind(2));
	asm.beq('stop_done');
	asm.clr('w', asm.ind(2));
	asm.move('w', asm.ind(1), a(0));
	asm.tst('w', asm.disp(1, 8));
	asm.bne('stop_nibble');
	asm.clr('b', asm.ind(0));
	asm.bra('stop_ack');
	asm.label('stop_nibble');
	asm.move('b', asm.ind(0), d(0));
	asm.andi('b', 0xf0, d(0));
	asm.move('b', d(0), asm.ind(0));
	asm.label('stop_ack');
	asm.bsr('clear_service');
	asm.label('stop_done');
	asm.rts();

	asm.label('clear_service');
	asm.move('w', asm.disp(1, 4), d(0));
	asm.move('w', asm.disp(1, 6), d(1));
	asm.tst('w', d(1));
	asm.bne('clear_bank_b');
	asm.bclrDn(0, asm.abs(0xfffffa0f));
	asm.bclrDn(0, asm.abs(0xfffffa0b));
	asm.rts();
	asm.label('clear_bank_b');
	asm.bclrDn(0, asm.abs(0xfffffa11));
	asm.bclrDn(0, asm.abs(0xfffffa0d));
	asm.rts();

	asm.label('select_hw');
	asm.lea(asm.pc('slot_a'), 2);
	asm.lea(asm.pc('hw_a'), 1);
	asm.cmp('b', asm.imm(1), 0);
	asm.beq('select_done');
	asm.lea(asm.disp(2, 28), 2);
	asm.lea(asm.pc('hw_b'), 1);
	asm.cmp('b', asm.imm(2), 0);
	asm.beq('select_done');
	asm.lea(asm.disp(2, 28), 2);
	asm.lea(asm.pc('hw_d'), 1);
	asm.label('select_done');
	asm.rts();

	asm.label('silence');
	asm.move('b', asm.imm(7), asm.abs(YM_ADDR));
	asm.move('b', asm.imm(0x3f), asm.abs(YM_DATA));
	for (const register of [8, 9, 10]) {
		asm.move('b', asm.imm(register), asm.abs(YM_ADDR));
		asm.clr('b', asm.abs(YM_DATA));
	}
	asm.rts();

	asm.label('hw_a');
	asm.u16(0xfa19);
	asm.u16(0xfa1f);
	asm.u16(5);
	asm.u16(0);
	asm.u16(0);
	asm.label('hw_b');
	asm.u16(0xfa1b);
	asm.u16(0xfa21);
	asm.u16(0);
	asm.u16(0);
	asm.u16(0);
	asm.label('hw_d');
	asm.u16(0xfa1d);
	asm.u16(0xfa25);
	asm.u16(4);
	asm.u16(1);
	asm.u16(1);

	asm.label('saved');
	for (let byte = 0; byte < 22; byte++) {
		asm.u8(0);
	}
	asm.label('state');
	asm.u16(0);
	asm.u16(0);
	asm.label('slot_a');
	slotWords(asm);
	asm.label('slot_b');
	slotWords(asm);
	asm.label('slot_d');
	slotWords(asm);
	asm.even();
	asm.label('song');

	const code = asm.link();
	return {
		code,
		init: asm.labelOffset('init'),
		exit: asm.labelOffset('exit'),
		play: asm.labelOffset('play')
	};
}

function pushAscii(out: number[], text: string): void {
	for (const char of text) {
		const code = char.charCodeAt(0);
		out.push(code >= 32 && code < 127 ? code : 0x3f);
	}
}

function pushTag(out: number[], tag: string, value?: string): void {
	pushAscii(out, tag);
	if (value !== undefined) {
		pushAscii(out, value);
		out.push(0);
	}
}

function even(out: number[]): void {
	if (out.length & 1) {
		out.push(0);
	}
}

function u16be(out: number[], value: number): void {
	out.push((value >> 8) & 0xff, value & 0xff);
}

function u32be(out: number[], value: number): void {
	u16be(out, value >>> 16);
	u16be(out, value);
}

export type SndhHeaderInfo = {
	title?: string;
	author?: string;
	interruptHz: number;
	frameCount: number;
	usedTimers: readonly SndhTimerId[];
};

export function linkSndh(song: Uint8Array, info: SndhHeaderInfo): Uint8Array {
	const player = assemblePlayer();
	const header: number[] = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
	pushTag(header, 'SNDH');
	const title = info.title?.trim();
	const author = info.author?.trim();
	if (title) {
		pushTag(header, 'TITL', title);
	}
	if (author) {
		pushTag(header, 'COMM', author);
	}
	pushTag(header, 'CONV', 'Bitphase');
	pushTag(header, '##01', '');
	pushTag(header, `TC${info.interruptHz}`, '');
	even(header);
	pushTag(header, 'TIME');
	u16be(header, Math.min(65535, Math.max(1, Math.round(info.frameCount / info.interruptHz))));
	even(header);
	pushTag(header, 'FRMS');
	u32be(header, info.frameCount);
	if (info.usedTimers.length > 0) {
		even(header);
		pushTag(header, 'FLAG');
		header.push(0x7e);
		for (const timer of info.usedTimers) {
			header.push(timer.charCodeAt(0) + 0x20, 0);
		}
		header.push(0);
	}
	even(header);
	pushTag(header, 'HDNS');
	const file = new Uint8Array(header.length + player.code.length + song.length);
	file.set(header, 0);
	file.set(player.code, header.length);
	file.set(song, header.length + player.code.length);
	const patch = (at: number, target: number) => {
		const disp = target - (at + 2);
		file[at] = 0x60;
		file[at + 1] = 0x00;
		file[at + 2] = (disp >> 8) & 0xff;
		file[at + 3] = disp & 0xff;
	};
	patch(0, header.length + player.init);
	patch(4, header.length + player.exit);
	patch(8, header.length + player.play);
	return file;
}
