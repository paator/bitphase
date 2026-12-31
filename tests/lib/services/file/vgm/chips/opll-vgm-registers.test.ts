import path from 'node:path';
import { describe, expect, it } from 'vitest';
import type { InstrumentMacros } from '@/lib/chips/base/instrument-macros';
import { loadOpllRuntimeModules } from '@/lib/chips/opll/runtime';
import { OPLL_NTSC_CLOCK } from '@/lib/chips/opll/schema';
import { encodeCapturedVgm } from '@/lib/services/file/vgm/vgm-export';
import { captureVgmProject } from '@/lib/services/file/vgm/vgm-shared-capture';
import { VGM_HEADER_SIZE } from '@/lib/services/file/vgm/vgm-encoder';
import { OPLL_VGM_CODEC } from '@/lib/services/file/vgm/chips/opll-vgm-codec';
import { Effect } from '@/lib/models/song';
import { makeOpllProject, makeOpllSong } from '../../../../../helpers/opll-project';

const YM2413_WRITE = 0x51;
const SECOND_YM2413_WRITE = 0xa1;
const WAIT_SAMPLES = 0x61;
const RHYTHM = 0x0e;

async function exportVgm(
	songs: ReturnType<typeof makeOpllSong>[],
	patch?: number,
	macros?: InstrumentMacros
): Promise<DataView> {
	const project = makeOpllProject(songs, patch);
	project.instruments[0]!.macros = macros;
	const opll = await loadOpllRuntimeModules(
		(file) => import(path.join(process.cwd(), 'public', file))
	);
	const captured = await captureVgmProject(
		project,
		[{ codec: OPLL_VGM_CODEC, songIndices: songs.map((_, index) => index) }],
		{ modules: { opll } }
	);
	return new DataView(encodeCapturedVgm(project, captured));
}

function firstFrameRegisters(view: DataView, command: number): Map<number, number> {
	const registers = new Map<number, number>();
	for (let at = VGM_HEADER_SIZE; at < view.byteLength; at += 3) {
		const code = view.getUint8(at);
		if (code >= 0x70 && code <= 0x7f) {
			at -= 2;
			continue;
		}
		if (code === WAIT_SAMPLES) break;
		if (code === command) registers.set(view.getUint8(at + 1), view.getUint8(at + 2));
	}
	return registers;
}

describe('opll vgm export', () => {
	it.each([4, 0, -3])('writes an A of octave %i on the first channel', async (octave) => {
		const song = makeOpllSong(false, [0]);
		song.patterns[0]!.channels[0]!.rows[0]!.note.octave = octave;
		const view = await exportVgm([song]);
		expect(view.getUint32(0x10, true)).toBe(OPLL_NTSC_CLOCK);

		const registers = firstFrameRegisters(view, YM2413_WRITE);
		const high = registers.get(0x20)!;
		const fnum = registers.get(0x10)! | ((high & 1) << 8);
		const block = (high >> 1) & 7;
		const frequency = (fnum * OPLL_NTSC_CLOCK) / 72 / 2 ** (19 - block);
		expect(Math.abs(1200 * Math.log2(frequency / (440 * 2 ** (octave - 4))))).toBeLessThan(
			octave < 0 ? 25 : 5
		);
		expect(high & 0x10).toBe(0x10);
		expect(registers.get(0x30)).toBe(0x80);
		expect(registers.get(0x21)! & 0x10).toBe(0);
		expect(registers.get(RHYTHM)).toBe(0);
	});

	it('plays drums through the rhythm register', async () => {
		const registers = firstFrameRegisters(
			await exportVgm([makeOpllSong(true, [6, 10])]),
			YM2413_WRITE
		);
		expect(registers.get(RHYTHM)).toBe(0x20 | 0x10 | 0x01);
	});

	it('turns the rhythm register on for the drums patch with nine channels', async () => {
		const view = await exportVgm([makeOpllSong(false, [6])], 16);
		const HI_HAT = 0x01;
		expect(firstFrameRegisters(view, YM2413_WRITE).get(RHYTHM)).toBe(0x20 | HI_HAT);
	});

	it('writes FM 7 instead of the bass drum after E400', async () => {
		const song = makeOpllSong(true, [6]);
		song.patterns[0]!.channels[0]!.rows[0]!.effects = [new Effect('E'.charCodeAt(0), 4, 0)];
		const registers = firstFrameRegisters(await exportVgm([song]), YM2413_WRITE);
		expect(registers.get(RHYTHM)).toBe(0);
		expect(registers.get(0x26)! & 0x10).toBe(0x10);
	});

	it('writes the operator macros into the custom voice', async () => {
		const macros = {
			carrierAttack: { values: [9], loop: 0 },
			carrierDecay: { values: [4], loop: 0 }
		};
		const view = await exportVgm([makeOpllSong(false, [0])], 0, macros);
		const registers = firstFrameRegisters(view, YM2413_WRITE);
		expect(registers.get(5)).toBe(0x94);
	});

	it('sends a second song to a second chip', async () => {
		const view = await exportVgm([makeOpllSong(false, [0]), makeOpllSong(false, [1])]);
		expect(view.getUint32(0x10, true)).toBe((OPLL_NTSC_CLOCK | 0x40000000) >>> 0);
		expect(firstFrameRegisters(view, YM2413_WRITE).get(0x20)! & 0x10).toBe(0x10);
		expect(firstFrameRegisters(view, SECOND_YM2413_WRITE).get(0x21)! & 0x10).toBe(0x10);
	});
});
