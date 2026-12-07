import { describe, expect, it } from 'vitest';
import { makeChip, makeTaym, makeTrak } from '@/lib/services/file/taym/model';
import { CHIP_TYPE_AY } from '@/lib/services/file/taym/spec';
import { convertTaym } from '@/lib/services/file/tap/aymax/convert';
import { packAymax } from '@/lib/services/file/tap/aymax/pack';
import { buildAymaxTap, buildPsgTap } from '@/lib/services/file/tap/build-tap';
import { packPsgBanks, playbackFrames, psgLoopPoint, registersAtLoop } from '@/lib/services/file/tap/psg/pack-psg';
import { defaultTapExportSettings } from '@/lib/services/file/tap/tap-settings';
import { LOADER_ENTRY_PATCH } from '@/lib/services/file/tap/zx-program';
import { decodeBase64 } from '@/lib/services/file/tap/binary';
import { psgPlayerBase64, tapLoaderBase64 } from '@/lib/services/file/tap/z80/player-bins';

function psgFile(frames: number[][]): Uint8Array {
	const bytes = [0x50, 0x53, 0x47, 0x1a, ...new Array<number>(12).fill(0)];
	const current = new Array<number>(14).fill(0);
	for (const frame of frames) {
		bytes.push(0xff);
		for (let register = 0; register < 14; register++) {
			const value = frame[register] ?? 0;
			if (value !== current[register]) {
				bytes.push(register, value);
				current[register] = value;
			}
		}
	}
	bytes.push(0xfd);
	return Uint8Array.from(bytes);
}

function frame(patch: Partial<Record<number, number>> = {}): number[] {
	const registers = new Array<number>(14).fill(0);
	registers[7] = 0x38;
	registers[13] = 0xff;
	for (const [register, value] of Object.entries(patch)) registers[Number(register)] = value ?? 0;
	return registers;
}

describe('PSG tape player', () => {
	it('plays packed register frames back, including a held frame', () => {
		const frames = [
			frame({ 0: 0x10, 1: 0x01, 8: 0x0c }),
			frame({ 0: 0x10, 1: 0x01, 8: 0x0c }),
			frame({ 0: 0x20, 8: 0x0a, 13: 0x0e }),
			frame({ 0: 0x20, 8: 0x0a }),
			frame({ 0: 0x10, 1: 0x01, 8: 0x0c })
		];
		frames.push(...Array.from({ length: 40 }, () => frame({ 0: 0x11, 8: 0x08 })));
		const banks = packPsgBanks(psgFile(frames));
		const played = playbackFrames(banks);
		expect(played).toHaveLength(frames.length);
		for (let index = 0; index < frames.length; index++) {
			expect(played[index]!.slice(0, 13)).toEqual(frames[index]!.slice(0, 13));
			if (frames[index]![13] !== 0xff) expect(played[index]![13]).toBe(frames[index]![13]);
		}
	});

	it('replays a phrase that the multi-frame matcher collapses', () => {
		const phrase = [
			frame({ 0: 0x10, 1: 0x02, 8: 0x0c }),
			frame({ 0: 0x30, 1: 0x04, 8: 0x08, 10: 0x05 })
		];
		const frames = Array.from({ length: 6 }, (_, index) => phrase[index % phrase.length]!);
		const banks = packPsgBanks(psgFile(frames));
		const played = playbackFrames(banks);
		expect(played).toHaveLength(frames.length);
		for (let index = 0; index < frames.length; index++) {
			expect(played[index]!.slice(0, 13)).toEqual(frames[index]!.slice(0, 13));
		}
	});

	it('resumes at a mid-song loop frame', () => {
		const frames = [
			frame({ 0: 0x11, 8: 0x0c }),
			frame({ 0: 0x11, 8: 0x0c }),
			frame({ 0: 0x22, 8: 0x0a }),
			frame({ 0: 0x33, 8: 0x08, 13: 0x0e }),
			frame({ 0: 0x44, 8: 0x04 })
		];
		const banks = packPsgBanks(psgFile(frames));
		const played = playbackFrames(banks);
		for (const index of [0, 1, 2, 4]) {
			expect([...registersAtLoop(banks, index).slice(0, 13)]).toEqual(played[index]!.slice(0, 13));
		}
		const phrase = [
			frame({ 0: 0x10, 1: 0x02, 8: 0x0c }),
			frame({ 0: 0x30, 1: 0x04, 8: 0x08, 10: 0x05 })
		];
		const repeated = Array.from({ length: 6 }, (_, index) => phrase[index % phrase.length]!);
		const packed = packPsgBanks(psgFile(repeated));
		const replay = playbackFrames(packed);
		expect([...registersAtLoop(packed, 3).slice(0, 13)]).toEqual(replay[3]!.slice(0, 13));
		const point = psgLoopPoint(banks, 2);
		const address = 0xc000 + point.offset;
		const resume = 0xc000 + point.resume;
		const record = new Uint8Array(20);
		record[0] = point.wait;
		record[1] = address & 0xff;
		record[2] = (address >> 8) & 0xff;
		record[3] = point.bank;
		record[4] = point.repeat;
		record[5] = resume & 0xff;
		record[6] = (resume >> 8) & 0xff;
		record.set(point.registers, 7);
		const player = decodeBase64(psgPlayerBase64);
		expect(player.slice(0x2f9, 0x321).every((byte) => byte === 0)).toBe(true);
		const tap = buildPsgTap(psgFile(frames), { ...defaultTapExportSettings, player: 'psg' }, 'loop', undefined, 2);
		expect(Buffer.from(tap).includes(Buffer.from(record))).toBe(true);
	});

	it('packs two AY chips into one Turbosound tape', () => {
		const tap = buildPsgTap(
			psgFile([frame({ 0: 0x10, 8: 0x0c }), frame({ 0: 0x12 })]),
			{ ...defaultTapExportSettings, player: 'psg' },
			'dual',
			psgFile([frame({ 0: 0x20, 8: 0x0a }), frame({ 0: 0x22 })])
		);
		expect(Buffer.from(tap).includes(Buffer.from([0x00, 0x00, 0x01, 0x02, 0x01, 0xc3]))).toBe(true);
		expect(
			Buffer.from(tap).includes(
				Buffer.from([0x01, 0xfd, 0xff, 0xf5, 0x3e, 0xff, 0xed, 0x79, 0xf1, 0xf5, 0xed, 0x79, 0xf6, 0x10, 0xed, 0x79, 0xf1, 0xc9])
			)
		).toBe(true);
	});

	it('prints a BASIC message and leaves it on screen', () => {
		const tap = buildPsgTap(psgFile([frame({ 0: 1, 8: 0x0f })]), {
			...defaultTapExportSettings,
			player: 'psg',
			message: 'Hello Spectrum'
		}, 'demo');
		expect(Buffer.from(tap).includes(Buffer.from('Hello Spectrum'))).toBe(true);
		expect(Buffer.from(tap).includes(Buffer.from([0xcd, 0x6b, 0x0d]))).toBe(false);
		expect(() =>
			buildPsgTap(psgFile([frame({ 0: 1 })]), {
				...defaultTapExportSettings,
				player: 'psg',
				message: 'X'.repeat(192)
			}, 'demo')
		).not.toThrow();
	});

	it('builds a TAP with the chosen border and an optional screen', () => {
		const screen = new Uint8Array(6912);
		screen[0] = 0xaa;
		const tap = buildPsgTap(psgFile([frame({ 0: 1, 8: 0x0f }), frame({ 0: 2 })]), {
			...defaultTapExportSettings,
			player: 'psg',
			border: 2,
			screen: { name: 'pic.scr', bytes: screen }
		}, 'demo');
		expect(tap[2]).toBe(0);
		expect(String.fromCharCode(...tap.slice(4, 8))).toBe('demo');
		const loader = decodeBase64(tapLoaderBase64);
		expect(loader[LOADER_ENTRY_PATCH - 1]).toBe(0xc3);
	});
});

describe('AYMax tape', () => {
	it('packs a plain register track and wraps it in a TAP', () => {
		const frames = [frame({ 0: 0x40, 8: 0x0a }), frame({ 0: 0x40, 8: 0x0a }), frame({ 0: 0x30, 8: 0x08 })];
		const psg = psgFile(frames);
		const taym = makeTaym(makeTrak(50, frames.length), {
			chips: [makeChip(1_773_400, { chipTypeId: CHIP_TYPE_AY, frameDataTag: 'PSG0' })],
			frameData: { PSG0: psg }
		});
		const streams = convertTaym(taym);
		expect(streams.psg.length).toBe(frames.length * 16);
		expect(streams.events.length).toBe(0);
		const packed = packAymax(streams.psg, streams.events, [], [], 0);
		expect(packed.kernelMask).toBe(0);
		expect(packed.pack.length).toBeGreaterThan(8);
		const tap = buildAymaxTap(taym, { ...defaultTapExportSettings, border: 4, loop: true }, 'plain', 0);
		expect(tap[0] + (tap[1] << 8)).toBeGreaterThan(17);
		expect(tap.length).toBeGreaterThan(packed.pack.length);
	});
});
