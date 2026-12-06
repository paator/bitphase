import { M68kAsm, type Ea } from './sndh-m68k';
import type { SndhTimerId } from './sndh-program';

// The host enters through three bra.w instructions at the start of the SNDH file:
// init, exit, then play. Timer C is the host's replay clock and calls play at the
// song interrupt rate. Timers A, B, and D run the TAYM programs between those calls.
// Their interrupt handlers are isr_a, isr_b, and isr_d.

// D0-D6 and A0-A4 are the registers the player clobbers. A5-A6 stay with the host.
// A7 is the stack. D7 holds the song's used-timer mask during init and exit.
const SAVED_D = [0, 1, 2, 3, 4, 5, 6];
const SAVED_A = [0, 1, 2, 3, 4];

// One slot is 28 bytes, one per MFP timer. active.w is at 0.
// type.w is 0 for an effect program and 1 for a digi sample.
// step.l, length.l, and loop.l are the phase inside that program.
// A loop of 0xFFFFFFFF, or a loop past length, means the program ends.
// prescale.w and count.w are the MFP delay last written for this slot.
// reg.w is the YM register a sample timer pokes. prog.l points at the program.
const SLOT_TYPE = 2;
const SLOT_STEP = 4;
const SLOT_LENGTH = 8;
const SLOT_LOOP = 12;
const SLOT_PRESCALE = 16;
const SLOT_COUNT = 18;
const SLOT_REG = 20;
const SLOT_PROG = 24;

// YM2149 register select and data. move.w of $8800 sign-extends to $FFFF8800.
const YM_ADDR = 0xffff8800;
const YM_DATA = 0xffff8802;

type PlayerImage = {
	code: Uint8Array;
	init: number;
	exit: number;
	play: number;
};

// 14 words: the slot fields above, including the unused word at offset 22.
function slotWords(asm: M68kAsm): void {
	for (let word = 0; word < 14; word++) {
		asm.u16(0);
	}
}

// Raise IPL to 7 so a timer interrupt cannot land halfway through init, play, or exit.
function saveSr(asm: M68kAsm): void {
	asm.moveFromSr(asm.pre(7));
	asm.oriToSr(0x0700);
}

function restoreSr(asm: M68kAsm): void {
	asm.moveToSr(asm.post(7));
}

// D2 is the YM register, D1 is the value. Select, then write data.
function writeYm(asm: M68kAsm): void {
	asm.move('b', asm.dn(2), asm.abs(YM_ADDR));
	asm.move('b', asm.dn(1), asm.abs(YM_DATA));
}

// D7 bit maskBit selects this timer. mfpBit is its enable bit in IER/IMR.
// Timer A is mask bit 0 but IERA bit 5, vector $134.
// Timer B is mask bit 1 and IERA bit 0, vector $120.
// Timer D is mask bit 2 and IERB bit 4, vector $110.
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

// Drop a pending or in-service bit before the host vector is restored, so a
// timer that fired during exit cannot jump into the player afterwards.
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

	// Save the three timer vectors and the MFP bytes exit will put back.
	// Order matches the restore in exit: $110, $120, $134, then
	// IERA, IERB, IMRA, IMRB, TACR, TBCR, TCDCR, TADR, TBDR, TDDR.
	// Timers are armed later, from play, not here.
	asm.label('init');
	saveSr(asm);
	asm.lea(asm.pc('saved'), 0);
	asm.move('l', asm.abs(0x110), asm.post(0));
	asm.move('l', asm.abs(0x120), asm.post(0));
	asm.move('l', asm.abs(0x134), asm.post(0));
	for (const addr of [0xfffffa07, 0xfffffa09, 0xfffffa13, 0xfffffa15, 0xfffffa19, 0xfffffa1b, 0xfffffa1d, 0xfffffa1f, 0xfffffa21, 0xfffffa25]) {
		asm.move('b', asm.abs(addr), asm.post(0));
	}
	// state is one frame word, one ended word, and three 14-word slots: 44 words.
	// dbra stops after the iteration that counts 0, so the counter is 43.
	asm.lea(asm.pc('state'), 0);
	asm.move('w', asm.imm(43), d(0));
	asm.label('clear_state');
	asm.clr('w', asm.post(0));
	asm.dbra(0, 'clear_state');
	// Song+4 is the used-timer mask: bit 0 Timer A, bit 1 Timer B, bit 2 Timer D.
	asm.lea(asm.pc('song'), 3);
	asm.move('w', asm.disp(3, 4), d(7));
	enableTimer(asm, 0, 5, 0xfffffa07, 0xfffffa13, 0x134, 'isr_a', 'skip_a');
	enableTimer(asm, 1, 0, 0xfffffa07, 0xfffffa13, 0x120, 'isr_b', 'skip_b');
	enableTimer(asm, 2, 4, 0xfffffa09, 0xfffffa15, 0x110, 'isr_d', 'skip_d');
	restoreSr(asm);
	asm.rts();

	// Silence the YM after the MFP is back the way the host left it.
	// Clearing the in-service bits first matters: restoring a vector while
	// that timer's service bit is still set would take the interrupt immediately.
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

	// One replay tick. state+0 is the frame index, state+2 is the ended flag.
	// A song with no loop sets ended once the last frame has been played, and
	// later play calls return without touching the YM.
	asm.label('play');
	saveSr(asm);
	asm.movemToMem(asm.pre(7), SAVED_D, SAVED_A);
	asm.lea(asm.pc('state'), 2);
	asm.tst('w', asm.disp(2, 2));
	asm.bne('play_out');
	asm.lea(asm.pc('song'), 3);
	// move.w leaves the high half of D6 alone, and the index is used as a long
	// below, so the high half has to be cleared first.
	asm.clr('l', d(6));
	asm.move('w', asm.ind(2), d(6));
	// song+8 is the directory offset. Each entry is the offset of one frame.
	// Both offsets are relative to the song base in A3.
	asm.move('l', asm.disp(3, 8), d(0));
	asm.move('l', a(3), a(0));
	asm.adda('l', d(0), 0);
	asm.move('l', d(6), d(0));
	asm.lsl('l', 2, 0);
	asm.adda('l', d(0), 0);
	asm.move('l', asm.ind(0), d(0));
	asm.move('l', a(3), a(0));
	asm.adda('l', d(0), 0);
	// Frame: pair-byte count, register/value bytes, then 6-byte timer commands
	// ending in a 0 hardware id. Stops are applied before the pairs, and starts
	// after them, so a released register is rewritten and a new step 0 is not.
	asm.move('w', asm.ind(0), d(6));
	asm.lea(asm.disp(0, 2), 4);
	asm.move('l', a(4), a(1));
	asm.adda('w', d(6), 1);

	// First pass only honours command 3 (stop). A1 walks the commands, A0 and
	// A4 stay on the frame so the pair pass can still find them.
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

	// D6 pair bytes, two per YM write. D2 is the register and D1 the value.
	asm.label('stops_done');
	asm.label('foreground');
	asm.tst('w', d(6));
	asm.beq('foreground_done');
	asm.move('b', asm.post(4), d(2));
	asm.move('b', asm.post(4), d(1));
	writeYm(asm);
	asm.subq('w', 2, d(6));
	asm.bne('foreground');
	// Commands sit just after the pairs. The count word is still at (A0).
	asm.label('foreground_done');
	asm.move('w', asm.ind(0), d(6));
	asm.lea(asm.disp(0, 2), 1);
	asm.adda('w', d(6), 1);

	// Second pass. Command 1 starts a program at step 0. Command 2 keeps the
	// current step and swaps in a new program. Command 3 was handled above.
	// The long at command+2 is the program offset from the song base.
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

	// Advance the frame. song+0 is the frame count, song+2 is the loop frame.
	// 0xFFFF means the song does not loop. cmp sets carry when D0 is below the
	// count, so a frame still inside the song is stored as-is.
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

	// Each ISR points A2 at its slot and A1 at its hardware descriptor, then
	// shares tick. movem/rte bracket the call so the interrupted play returns
	// to the same registers. IPL is already raised by the interrupt itself.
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

	// Advance one step and arm the MFP with that step's delay.
	// An inactive slot still clears the service bit: a stale interrupt must
	// not sit in-service and block every later one.
	// cmp.l is D0 minus D1. Carry means the step is still inside the program.
	// A loop index at or past the length stops the timer instead of wrapping.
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
	// Effect steps are 16 bytes and start at program+8.
	asm.move('l', asm.disp(2, SLOT_PROG), a(0));
	asm.lea(asm.disp(0, 8), 0);
	asm.move('l', d(0), d(5));
	asm.lsl('l', 4, 5);
	asm.adda('l', d(5), 0);
	asm.bsr('write_step');
	asm.bsr('arm_timer');
	asm.bra('tick_eoi');
	// Sample bytes start at program+16. D0 is the sample index.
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

	// D3 is the program offset from the song base in A3. A2 is the slot, A1 the
	// hardware descriptor. START always restarts at step 0, even if this slot
	// was already running. The first step is written now, and the MFP is armed
	// with that step's period; the interrupt then advances to the next step.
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
	// Effect header: type.w, step count.w, loop.l, then the 16-byte steps.
	// The count is zero-extended because the slot stores length as a long.
	asm.clr('l', d(0));
	asm.move('w', asm.disp(0, 2), d(0));
	asm.move('l', d(0), asm.disp(2, SLOT_LENGTH));
	asm.move('l', asm.disp(0, 4), d(0));
	asm.move('l', d(0), asm.disp(2, SLOT_LOOP));
	asm.lea(asm.disp(0, 8), 0);
	asm.bsr('write_step');
	asm.bsr('arm_timer');
	asm.rts();

	// Sample header: type.w, YM register.w, MFP count.w, prescaler.w,
	// length.l, loop.l, then one baked volume byte per sample.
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

	// MODULATE keeps the slot and its step. The new program supplies the loop
	// and the length, and clamp_step pulls the step back if the new program is
	// shorter. Rewriting the step also restarts the MFP delay.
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

	// D0 is the step, D1 is the new length. A step still inside the program is
	// kept. Otherwise the step becomes the loop index, or 0 when that loop
	// would not wrap. The early rts leaves the loop value in D0.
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

	// A0 points at one effect step: count.b, prescaler.b, write count.b, pad,
	// then up to six register/value pairs. D3 and D4 leave holding the count
	// and prescaler for arm_timer. Nothing in here calls a subroutine, so
	// those two registers are still intact when write_step returns.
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

	// D3 is the MFP count, D4 the prescaler (1-7). Data is written before the
	// control byte so the delay that starts now is the new one. In delay mode
	// the timer stops at zero, and a running timer would otherwise keep the
	// old reload, so every step rewrites both registers.
	// movea.w sign-extends the $FAxx descriptor address to $FFFFFAxx.
	// Timer D lives in the low nibble of TCDCR, which it shares with Timer C.
	// The high nibble is Timer C's prescaler and must be left alone.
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

	// Stopping clears the control byte, or only the low nibble for Timer D.
	// An already idle slot returns without touching the MFP.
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

	// Software end of interrupt. The descriptor's bit number is in D0 and its
	// bank selects the register pair: 0 clears ISRA and IPRA, anything else
	// clears ISRB and IPRB. Both the in-service and pending bits are cleared.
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

	// D0.b is the hardware id from the command: 1 Timer A, 2 Timer B, 3 Timer D.
	// On return A2 is that slot and A1 is its descriptor. D1, D3, and A3 are
	// left alone. Any id other than 1 or 2 falls through to Timer D.
	// Slots are 28 bytes apart, so the second and third are two words of lea past A.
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

	// Mixer off on every channel ($3F), then volume 0 on A, B, and C.
	asm.label('silence');
	asm.move('b', asm.imm(7), asm.abs(YM_ADDR));
	asm.move('b', asm.imm(0x3f), asm.abs(YM_DATA));
	for (const register of [8, 9, 10]) {
		asm.move('b', asm.imm(register), asm.abs(YM_ADDR));
		asm.clr('b', asm.abs(YM_DATA));
	}
	asm.rts();

	// Hardware descriptors. Each is five words:
	// control address, data address, enable bit, register bank, nibble flag.
	// Addresses are stored as absolute shorts; movea.w sign-extends them.
	// Bank 0 is the A interrupt registers, bank 1 the B registers.
	// The nibble flag is set only for Timer D.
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

	// 3 long vectors followed by the 10 MFP bytes saved in init. 22 bytes.
	asm.label('saved');
	for (let byte = 0; byte < 22; byte++) {
		asm.u8(0);
	}
	// frame.w, ended.w, then slot A, slot B, slot D.
	asm.label('state');
	asm.u16(0);
	asm.u16(0);
	asm.label('slot_a');
	slotWords(asm);
	asm.label('slot_b');
	slotWords(asm);
	asm.label('slot_d');
	slotWords(asm);
	// The song bytes are appended immediately after this label. lea song(pc)
	// can reach it because the label is still inside the 16-bit PC range of
	// the player. Later accesses add a 32-bit offset to that base.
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
	// bra.w displacement is relative to the word after the opcode.
	// The three entry points are init, exit, and play, which is the SNDH order.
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
