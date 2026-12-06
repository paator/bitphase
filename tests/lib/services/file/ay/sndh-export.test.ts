import { describe, expect, it } from 'vitest';
import { M68kAsm, registerMask, reverseRegisterMask } from '@/lib/services/file/ay/sndh-m68k';
import { encodeMfpDelay } from '@/lib/services/file/ay/sndh-mfp';
import { compileSndhSong } from '@/lib/services/file/ay/sndh-program';
import { linkSndh } from '@/lib/services/file/ay/sndh-player';
import { buildTaymFromCapture, type SongCaptureResult } from '@/lib/services/file/taym/taym-builder';
import {
	createDisabledTaymSampleStates,
	createDisabledTimerCaptureStates,
	type SongCaptureFrame
} from '@/lib/services/file/ay/ay-export-utils';
import { SndhMachine } from './sndh-machine';

const LOAD = 0x10000;

function asmWord(asm: M68kAsm): number[] {
	return [...asm.link()];
}

function baseFrame(): SongCaptureFrame {
	return {
		registers: [0, 0, 0, 0, 0, 0, 0, 0b00111111, 0, 0, 0, 0, 0, 0xff],
		...createDisabledTimerCaptureStates(),
		samples: createDisabledTaymSampleStates()
	};
}

function capture(frames: SongCaptureFrame[]): SongCaptureResult {
	return {
		frames,
		orderIndices: frames.map(() => 0),
		rowStarts: [0],
		songEnded: true,
		instruments: [],
		chipFrequency: 2_000_000,
		interruptFrequency: 50,
		isYm: false
	};
}

function sndhFor(frames: SongCaptureFrame[]): Uint8Array {
	const taym = buildTaymFromCapture(capture(frames));
	const compiled = compileSndhSong(
		taym,
		frames.map((frame) => frame.registers)
	);
	return linkSndh(compiled.data, {
		title: 'Timer',
		author: 'Bitphase',
		interruptHz: compiled.interruptHz,
		frameCount: compiled.frameCount,
		usedTimers: compiled.usedTimers
	});
}

function boot(file: Uint8Array): SndhMachine {
	const machine = new SndhMachine(file, LOAD);
	machine.jsr(LOAD);
	return machine;
}

function play(machine: SndhMachine): void {
	machine.jsr(LOAD + 8);
}

describe('68000 assembler anchors', () => {
	it('encodes the opcodes the SNDH player depends on', () => {
		const asm = new M68kAsm();
		asm.rts();
		asm.move('l', asm.imm(0), asm.dn(0));
		asm.lea(asm.abs(0x8800), 0);
		asm.moveFromSr(asm.pre(7));
		asm.oriToSr(0x0700);
		asm.lsl('l', 1, 0);
		asm.addq('l', 1, asm.dn(0));
		asm.move('w', asm.dn(0), asm.ind(0));
		asm.movemToMem(asm.pre(7), [0, 1, 2, 3, 4, 5, 6, 7], [0, 1, 2, 3, 4, 5, 6]);
		asm.bsetImm(5, asm.abs(0xfffffa07));
		expect(asmWord(asm)).toEqual([
			0x4e, 0x75, 0x20, 0x3c, 0x00, 0x00, 0x00, 0x00, 0x41, 0xf8, 0x88, 0x00, 0x40, 0xe7, 0x00,
			0x7c, 0x07, 0x00, 0xe3, 0x88, 0x52, 0x80, 0x30, 0x80, 0x48, 0xe7, 0xff, 0xfe, 0x08, 0xf8,
			0x00, 0x05, 0xfa, 0x07
		]);
		expect(reverseRegisterMask(registerMask([0, 1, 2, 3, 4, 5, 6, 7], [0, 1, 2, 3, 4, 5, 6]))).toBe(
			0xfffe
		);
	});
});

describe('SNDH timer export', () => {
	it('plays register changes without arming an MFP timer', () => {
		const first = baseFrame();
		const second = baseFrame();
		second.registers = [...first.registers];
		second.registers[0] = 0x34;
		const file = sndhFor([first, second]);
		const text = Buffer.from(file).toString('latin1');
		expect(text).toContain('SNDH');
		expect(text).toContain('TC50');
		expect(text).toContain('CONVBitphase');
		expect(text).not.toContain('FLAG');

		const machine = new SndhMachine(file, LOAD);
		const timerC = 0x70;
		machine.setMfpByte(0xfffffa1d, timerC);
		machine.jsr(LOAD);
		expect(machine.mfpByte(0xfffffa07)).toBe(0);
		expect(machine.mfpByte(0xfffffa1d)).toBe(timerC);
		play(machine);
		expect(machine.ym[0]).toBe(0);
		play(machine);
		expect(machine.ym[0]).toBe(0x34);
		expect(machine.mfpByte(0xfffffa19)).toBe(0);
		machine.jsr(LOAD + 4);
		expect(machine.ym[8]).toBe(0);
		expect(machine.mfpByte(0xfffffa1d)).toBe(timerC);
	});

	it('runs a sync-buzzer on Timer A and leaves Timer C alone', () => {
		const frame = baseFrame();
		frame.syncbuzzer[1] = {
			enabled: true,
			pwm: true,
			period: 869,
			periodLow: 803,
			waveform: [13, 9],
			waveformLoop: 0
		};
		const silent = baseFrame();
		const file = sndhFor([frame, silent]);
		const text = Buffer.from(file).toString('latin1');
		expect(text).toContain('FLAG~a\0');

		const machine = new SndhMachine(file, LOAD);
		machine.setMfpByte(0xfffffa1d, 0x70);
		const savedVector = 0x11111111;
		machine.write32(0x134, savedVector);
		machine.jsr(LOAD);
		expect(machine.mfpByte(0xfffffa07) & 0x20).toBe(0x20);
		expect(machine.mfpByte(0xfffffa07) & 0x01).toBe(0);
		play(machine);
		expect(machine.ym[13]).toBe(13);
		expect(machine.mfpByte(0xfffffa1d)).toBe(0x70);
		const delay = encodeMfpDelay(2_000_000 / (8 * 869));
		expect(machine.mfpByte(0xfffffa19)).toBe(delay.prescaler);
		expect(machine.mfpByte(0xfffffa1f)).toBe(delay.count);

		machine.interrupt(0x134);
		expect(machine.ym[13]).toBe(9);
		const low = encodeMfpDelay(2_000_000 / (8 * 803));
		expect(machine.mfpByte(0xfffffa1f)).toBe(low.count);
		machine.interrupt(0x134);
		expect(machine.ym[13]).toBe(13);

		play(machine);
		expect(machine.mfpByte(0xfffffa19)).toBe(0);
		expect(machine.ym[13]).toBe(0xff);
		machine.jsr(LOAD + 4);
		expect(machine.read32(0x134)).toBe(savedVector);
		expect(machine.mfpByte(0xfffffa1d)).toBe(0x70);
	});

	it('runs the third effect on Timer D and keeps Timer C in the high nibble', () => {
		const frame = baseFrame();
		for (let channel = 0; channel < 3; channel++) {
			frame.sid[channel] = {
				enabled: true,
				pwm: false,
				period: 200 + channel,
				periodLow: 200 + channel,
				baseVolume: 15,
				waveform: [15, 0],
				waveformLoop: 0
			};
		}
		const file = sndhFor([frame]);
		const machine = new SndhMachine(file, LOAD);
		machine.setMfpByte(0xfffffa1d, 0x70);
		machine.jsr(LOAD);
		play(machine);
		expect(machine.ym[8]).toBe(15);
		expect(machine.ym[9]).toBe(15);
		expect(machine.ym[10]).toBe(15);
		expect(machine.mfpByte(0xfffffa1d) & 0xf0).toBe(0x70);
		expect(machine.mfpByte(0xfffffa1d) & 0x0f).not.toBe(0);
		machine.interrupt(0x110);
		expect(machine.ym[10]).toBe(0);
		expect(machine.ym[8]).toBe(15);
		expect(machine.mfpByte(0xfffffa1d) & 0xf0).toBe(0x70);
	});

	it('steps a digi sample on Timer A', () => {
		const frame = baseFrame();
		frame.samples![0] = {
			enabled: true,
			instanceId: 1,
			sampleBytes: [255, 0, 128],
			loopIndex: 0,
			rateHz: 8000,
			volume: 15
		};
		const file = sndhFor([frame]);
		const machine = boot(file);
		play(machine);
		expect(machine.ym[8]).toBe(15);
		machine.interrupt(0x134);
		expect(machine.ym[8]).toBe(0);
		machine.interrupt(0x134);
		expect(machine.ym[8]).not.toBe(0);
		machine.interrupt(0x134);
		expect(machine.ym[8]).toBe(15);
		expect(machine.mfpByte(0xfffffa19)).not.toBe(0);
	});

	it('refuses a song that needs four hardware timers at once', () => {
		const frame = baseFrame();
		for (let channel = 0; channel < 3; channel++) {
			frame.sid[channel] = {
				enabled: true,
				pwm: false,
				period: 200,
				periodLow: 200,
				baseVolume: 15,
				waveform: [15, 0],
				waveformLoop: 0
			};
		}
		frame.samples![0] = {
			enabled: true,
			instanceId: 1,
			sampleBytes: [10, 20],
			loopIndex: -1,
			rateHz: 4000,
			volume: 15
		};
		const taym = buildTaymFromCapture(capture([frame]));
		expect(() => compileSndhSong(taym, [frame.registers])).toThrow(/timers A, B, and D/);
	});
});
