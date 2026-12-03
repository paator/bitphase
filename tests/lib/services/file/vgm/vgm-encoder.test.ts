import { describe, expect, it } from 'vitest';
import { Project } from '@/lib/models/project';
import type { SongCaptureFrame } from '@/lib/services/file/ay/ay-export-utils';
import { encodeCapturedVgm } from '@/lib/services/file/vgm/vgm-export';
import type { VgmProjectCapture } from '@/lib/services/file/vgm/vgm-shared-capture';
import { AY_VGM_CODEC } from '@/lib/services/file/vgm/chips/ay-vgm-codec';
import { NES_VGM_CODEC } from '@/lib/services/file/vgm/chips/nes-vgm-codec';
import { SAA_VGM_CODEC } from '@/lib/services/file/vgm/chips/saa-vgm-codec';
import {
	appendDataBlock,
	appendWait,
	buildGd3Tag,
	encodeVgm,
	samplesPerInterrupt,
	VGM_CMD_END,
	VGM_CMD_WAIT_882,
	VGM_DUAL_CHIP_CLOCK_BIT,
	VGM_HEADER_SIZE,
	VGM_VERSION_1_71
} from '@/lib/services/file/vgm/vgm-encoder';
import {
	appendAyWrite,
	resolveVgmAyType,
	VGM_AY_TYPE_AY8910,
	VGM_AY_TYPE_YM2149,
	VGM_CMD_AY8910,
	VGM_HEADER_AY8910_CLOCK,
	VGM_HEADER_AY8910_TYPE
} from '@/lib/services/file/vgm/chips/ay-vgm-commands';
import {
	appendNesWrite,
	VGM_CMD_NES_APU,
	VGM_HEADER_NES_APU_CLOCK
} from '@/lib/services/file/vgm/chips/nes-vgm-commands';
import {
	appendSaaWrite,
	VGM_CMD_SAA1099,
	VGM_HEADER_SAA1099_CLOCK
} from '@/lib/services/file/vgm/chips/saa-vgm-commands';
import { convertNesRegisterStateToApuRegs } from '@/lib/services/file/nes/nes-register-export';

describe('vgm-encoder', () => {
	it('encodes header clocks, dual bit, AY type, and GD3', () => {
		const commands = [VGM_CMD_WAIT_882];
		const buffer = encodeVgm({
			chips: [
				{
					clockOffset: VGM_HEADER_AY8910_CLOCK,
					clock: 1773400,
					dual: true,
					bytes: [[VGM_HEADER_AY8910_TYPE, VGM_AY_TYPE_YM2149]]
				},
				{ clockOffset: VGM_HEADER_NES_APU_CLOCK, clock: 1789773, dual: false }
			],
			totalSamples: 882,
			rateHz: 50,
			commands: Uint8Array.from(commands),
			gd3: {
				trackName: 'Test',
				author: 'Author',
				systemName: 'AY-3-8910'
			}
		});

		const view = new DataView(buffer);
		const bytes = new Uint8Array(buffer);
		expect(String.fromCharCode(bytes[0], bytes[1], bytes[2], bytes[3])).toBe('Vgm ');
		expect(view.getUint32(0x08, true)).toBe(VGM_VERSION_1_71);
		expect(view.getUint32(0x74, true) & ~VGM_DUAL_CHIP_CLOCK_BIT).toBe(1773400);
		expect(view.getUint32(0x74, true) & VGM_DUAL_CHIP_CLOCK_BIT).toBe(VGM_DUAL_CHIP_CLOCK_BIT);
		expect(bytes[0x78]).toBe(VGM_AY_TYPE_YM2149);
		expect(view.getUint32(0x84, true)).toBe(1789773);
		expect(view.getUint32(0x18, true)).toBe(882);
		expect(view.getUint32(0x34, true)).toBe(VGM_HEADER_SIZE - 0x34);
		expect(bytes[VGM_HEADER_SIZE]).toBe(VGM_CMD_WAIT_882);
		expect(bytes[VGM_HEADER_SIZE + 1]).toBe(VGM_CMD_END);
		expect(view.getUint32(0x14, true)).toBeGreaterThan(0);
	});

	it('writes the SAA1099 clock at 0xC8 and uses address bit 7 for the second chip', () => {
		const commands: number[] = [];
		appendSaaWrite(commands, 0x1c, 0x01, 0);
		appendSaaWrite(commands, 0x1c, 0x01, 1);
		expect(commands).toEqual([VGM_CMD_SAA1099, 0x1c, 0x01, VGM_CMD_SAA1099, 0x9c, 0x01]);

		const buffer = encodeVgm({
			chips: [{ clockOffset: VGM_HEADER_SAA1099_CLOCK, clock: 8_000_000, dual: true }],
			totalSamples: 882,
			rateHz: 50,
			commands: Uint8Array.from(commands)
		});
		const view = new DataView(buffer);
		expect(view.getUint32(0x08, true)).toBe(VGM_VERSION_1_71);
		expect(view.getUint32(0xc8, true) & ~VGM_DUAL_CHIP_CLOCK_BIT).toBe(8_000_000);
		expect(view.getUint32(0xc8, true) & VGM_DUAL_CHIP_CLOCK_BIT).toBe(VGM_DUAL_CHIP_CLOCK_BIT);
	});

	it('uses address bit 7 for second AY/NES chip', () => {
		const commands: number[] = [];
		appendAyWrite(commands, 0x07, 0x38, 0);
		appendAyWrite(commands, 0x07, 0x38, 1);
		appendNesWrite(commands, 0x15, 0x0f, 0);
		appendNesWrite(commands, 0x15, 0x0f, 1);
		expect(commands).toEqual([
			VGM_CMD_AY8910,
			0x07,
			0x38,
			VGM_CMD_AY8910,
			0x87,
			0x38,
			VGM_CMD_NES_APU,
			0x15,
			0x0f,
			VGM_CMD_NES_APU,
			0x95,
			0x0f
		]);
	});

	it('writes a data block with its type and little-endian size', () => {
		const commands: number[] = [];
		appendDataBlock(commands, 0xc2, [0x00, 0xc0, 0x1ff]);
		expect(commands).toEqual([0x67, 0x66, 0xc2, 3, 0, 0, 0, 0x00, 0xc0, 0xff]);
	});

	it('emits 882-sample wait for 50 Hz', () => {
		expect(samplesPerInterrupt(50)).toBe(882);
		const commands: number[] = [];
		appendWait(commands, 882);
		expect(commands).toEqual([VGM_CMD_WAIT_882]);
	});

	it('maps chipVariant to AY type', () => {
		expect(resolveVgmAyType('AY')).toBe(VGM_AY_TYPE_AY8910);
		expect(resolveVgmAyType('YM')).toBe(VGM_AY_TYPE_YM2149);
		expect(resolveVgmAyType('AY', true)).toBe(VGM_AY_TYPE_YM2149);
	});

	it('writes loop offset relative to 0x1C', () => {
		const commands = Uint8Array.from([VGM_CMD_WAIT_882]);
		const loopDataOffset = VGM_HEADER_SIZE;
		const buffer = encodeVgm({
			chips: [{ clockOffset: VGM_HEADER_NES_APU_CLOCK, clock: 1789773, dual: false }],
			totalSamples: 1764,
			loopDataOffset,
			loopSamples: 882,
			rateHz: 50,
			commands
		});
		const view = new DataView(buffer);
		expect(view.getUint32(0x1c, true)).toBe(loopDataOffset - 0x1c);
		expect(view.getUint32(0x20, true)).toBe(882);
	});

	it('builds GD3 with UTF-16LE strings', () => {
		const tag = buildGd3Tag({ trackName: 'A', author: 'B' });
		expect(String.fromCharCode(tag[0], tag[1], tag[2], tag[3])).toBe('Gd3 ');
		expect(tag[12]).toBe(0x41);
		expect(tag[13]).toBe(0x00);
	});
});

describe('nes register conversion', () => {
	it('maps active pulse channel to $4000-$4003 and $4015', () => {
		const registerState = {
			channels: [
				{
					enabled: true,
					period: 256,
					volume: 10,
					duty: 2,
					volumeReg: -1,
					lengthNibble: -1,
					sweepReg: 0x08
				},
				{ enabled: false, period: 0, volume: 0, duty: 2 },
				{ enabled: false, period: 0 },
				{ enabled: false },
				{ enabled: false }
			]
		};
		const regs = convertNesRegisterStateToApuRegs(registerState);
		expect(regs[0x00] & 0x0f).toBe(10);
		expect(regs[0x02]).toBe(0xff);
		expect(regs[0x03] & 0x07).toBe(0);
		expect(regs[0x15]).toBe(0x0f);
	});

	it('maps active noise channel to $400C/$400E/$400F and $4015', () => {
		const regs = convertNesRegisterStateToApuRegs({
			channels: [
				{ enabled: false, period: 0 },
				{ enabled: false, period: 0 },
				{ enabled: false, period: 0 },
				{
					enabled: true,
					volume: 12,
					volumeReg: 0x1c,
					noisePeriod: 5,
					noiseMode: true,
					lengthNibble: 0xf
				},
				{ enabled: false }
			]
		});
		expect(regs[0x0c]).toBe(0x1c);
		expect(regs[0x0e]).toBe(0x85);
		expect(regs[0x0f]).toBe(0x78);
		expect(regs[0x15]).toBe(0x0f);
	});

	it('leaves $4015 internal channels enabled when all channels are silent', () => {
		const regs = convertNesRegisterStateToApuRegs({
			channels: [
				{ enabled: false, period: 0, volume: 0, duty: 2 },
				{ enabled: false, period: 0, volume: 0, duty: 2 },
				{ enabled: false, period: 0 },
				{ enabled: false },
				{ enabled: false }
			]
		});
		expect(regs[0x00] & 0x0f).toBe(0);
		expect(regs[0x08]).toBe(0);
		expect(regs[0x0c] & 0x0f).toBe(0);
		expect(regs[0x15]).toBe(0x0f);
	});

	it('keeps a DPCM delta-counter write in $4011 without enabling the sample', () => {
		const regs = convertNesRegisterStateToApuRegs({
			channels: [
				{ enabled: false, period: 0, volume: 0, duty: 2 },
				{ enabled: false, period: 0, volume: 0, duty: 2 },
				{ enabled: false, period: 0 },
				{ enabled: false },
				{ enabled: false, dpcmDeltaHold: 0x5a, dpcmDeltaWrite: true }
			]
		});
		expect(regs[0x11]).toBe(0x5a);
		expect(regs[0x15] & 0x10).toBe(0);
	});

	it('maps a retriggered DPCM channel to $4010-$4013 and sets $4015 bit 4', () => {
		const regs = convertNesRegisterStateToApuRegs({
			channels: [
				{ enabled: false, period: 0 },
				{ enabled: false, period: 0 },
				{ enabled: false, period: 0 },
				{ enabled: false },
				{
					enabled: true,
					retrigger: true,
					dpcmPitch: 15,
					dpcmLoop: true,
					dpcmDelta: null,
					dpcmLengthReg: 1,
					dpcmBytes: [0xaa, 0x55]
				}
			]
		});
		expect(regs[0x10]).toBe(0x4f);
		expect(regs[0x11]).toBe(-1);
		expect(regs[0x12]).toBe(0);
		expect(regs[0x13]).toBe(1);
		expect(regs[0x15] & 0x10).toBe(0x10);
	});
});

describe('multi-chip VGM export', () => {
	it('writes two AY, two NES, and two SAA into one file', () => {
		const idle = { enabled: false };
		const ayFrame = (value: number) =>
			({
				registers: [value, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
				sid: [idle, idle, idle],
				syncbuzzer: [idle, idle, idle],
				fm: [idle, idle, idle],
				envFm: [idle, idle, idle],
				sample: [idle, idle, idle]
			}) as SongCaptureFrame;
		const saaFrame = (value: number) => ({
			registers: Array.from({ length: 32 }, (_, index) => (index === 0 ? value : 0)),
			envelopeRetrigger: [false, false] as [boolean, boolean]
		});
		const ayCaptures = [0, 1].map((index) => ({
			frames: [ayFrame(index + 1)],
			orderIndices: [0],
			instruments: [],
			chipFrequency: 1_773_400,
			interruptFrequency: 50,
			isYm: false
		}));
		const nesCaptures = [0, 1].map((index) => ({
			frames: [
				Array.from({ length: 0x16 }, (_, register) => (register === 0 ? index + 1 : 0))
			],
			dpcmFrames: [null],
			lengthReloads: [[]],
			orderIndices: [0],
			chipFrequency: 1_789_773,
			interruptFrequency: 50,
			songEnded: false
		}));
		const saaCaptures = [0, 1].map((index) => ({
			frames: [saaFrame(0x10 + index)],
			orderIndices: [0],
			chipFrequency: 8_000_000,
			interruptFrequency: 50
		}));
		const captured: VgmProjectCapture = {
			chips: [
				{ codec: AY_VGM_CODEC, songIndices: [0, 1], captures: ayCaptures },
				{ codec: NES_VGM_CODEC, songIndices: [2, 3], captures: nesCaptures },
				{ codec: SAA_VGM_CODEC, songIndices: [4, 5], captures: saaCaptures }
			],
			interruptFrequency: 50,
			orderIndices: [0],
			songEnded: true
		};
		const bytes = new Uint8Array(encodeCapturedVgm(new Project('Mix'), captured));
		const view = new DataView(bytes.buffer);
		expect(view.getUint32(0x08, true)).toBe(VGM_VERSION_1_71);
		expect(view.getUint32(0x74, true) & ~VGM_DUAL_CHIP_CLOCK_BIT).toBe(1_773_400);
		expect(view.getUint32(0x74, true) & VGM_DUAL_CHIP_CLOCK_BIT).toBe(VGM_DUAL_CHIP_CLOCK_BIT);
		expect(view.getUint32(0x84, true) & ~VGM_DUAL_CHIP_CLOCK_BIT).toBe(1_789_773);
		expect(view.getUint32(0x84, true) & VGM_DUAL_CHIP_CLOCK_BIT).toBe(VGM_DUAL_CHIP_CLOCK_BIT);
		expect(view.getUint32(0xc8, true) & ~VGM_DUAL_CHIP_CLOCK_BIT).toBe(8_000_000);
		expect(view.getUint32(0xc8, true) & VGM_DUAL_CHIP_CLOCK_BIT).toBe(VGM_DUAL_CHIP_CLOCK_BIT);

		const writes: Array<[number, number]> = [];
		for (let index = VGM_HEADER_SIZE; index < bytes.length; ) {
			const command = bytes[index];
			if (command === VGM_CMD_END) break;
			if (
				command === VGM_CMD_AY8910 ||
				command === VGM_CMD_NES_APU ||
				command === VGM_CMD_SAA1099
			) {
				writes.push([command, bytes[index + 1] ?? 0]);
				index += 3;
				continue;
			}
			if (command === 0x61) {
				index += 3;
				continue;
			}
			if (command === 0x62 || command === 0x63) {
				index += 1;
				continue;
			}
			throw new Error(`unexpected command ${command?.toString(16)}`);
		}
		expect(writes).toEqual(
			expect.arrayContaining([
				[VGM_CMD_AY8910, 0x00],
				[VGM_CMD_AY8910, 0x80],
				[VGM_CMD_NES_APU, 0x00],
				[VGM_CMD_NES_APU, 0x80],
				[VGM_CMD_SAA1099, 0x00],
				[VGM_CMD_SAA1099, 0x80]
			])
		);
	});
});
