import path from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { loadOpnRuntimeModules, type OpnRuntimeModules } from '@/lib/chips/opn/runtime';
import type { PsgExportModules } from '@/lib/services/file/ay/psg-export';
import { splitChipParts } from '@/lib/services/file/split-chip-parts';
import { buildTsfmTap } from '@/lib/services/file/tap/build-tap';
import {
	defaultTapExportSettings,
	type TapExportSettings
} from '@/lib/services/file/tap/tap-settings';
import { captureYm2203Chips, type TsfmCapture } from '@/lib/services/file/tap/tsfm/capture-ym2203';
import { TSFM_PLAYER_ENTRY, tsfmChunks } from '@/lib/services/file/tap/tsfm/tsfm-program';
import type { Ym2203Frame } from '@/lib/services/file/tap/tsfm/ym2203-frame';
import { LOADER_ENTRY_PATCH } from '@/lib/services/file/tap/zx-program';
import { TsfmTape } from '../../../../helpers/tsfm-tape';
import { makeOpnInstrument } from '../../../../helpers/opn-project';
import {
	makeYm2203Project,
	makeYm2203Songs,
	playNote,
	SSG_CHANNEL
} from '../../../../helpers/ym2203-project';

const settings: TapExportSettings = { ...defaultTapExportSettings, player: 'tsfm' };
const KEY = 0x28;
const SSG_MIXER = 7;
const SPLIT_MIXER = 0x100;

const load = <T>(file: string): Promise<T> => import(path.join(process.cwd(), 'public', file));

let modules: { opn: OpnRuntimeModules; ay: PsgExportModules };

beforeAll(async () => {
	const loadDefault = async (file: string) => (await load<{ default: unknown }>(file)).default;
	modules = {
		opn: await loadOpnRuntimeModules(load),
		ay: {
			AyumiState: await loadDefault('ay/ayumi-state.js'),
			TrackerPatternProcessor: await loadDefault('tracker/tracker-pattern-processor.js'),
			AYAudioDriver: await loadDefault('ay/ay-audio-driver.js'),
			AYChipRegisterState: await loadDefault('ay/ay-chip-register-state.js'),
			VirtualChannelMixer: await loadDefault('ay/virtual-channel-mixer.js')
		} as unknown as PsgExportModules
	};
});

function ssgFrame(
	patch: Record<number, number> = {},
	fmWrites: Ym2203Frame['fmWrites'] = []
): Ym2203Frame {
	const ssgRegisters = new Array<number>(14).fill(0);
	for (const [register, value] of Object.entries(patch)) ssgRegisters[Number(register)] = value;
	return { fmWrites, ssgRegisters, restartsEnvelope: false };
}

function noiseFrames(count: number): Ym2203Frame[] {
	let seed = 1;
	const noise = () => (seed = (seed * 48271) % 0x7fffffff) & 0xff;
	return Array.from({ length: count }, () => ssgFrame({ 0: noise(), 8: noise() & 15 }));
}

class ChipRegisters {
	private readonly values = new Map<number, number>();

	write(register: number, value: number): void {
		this.values.set(register === KEY ? (KEY << 8) | (value & 3) : register, value);
	}

	writeSsg(registers: readonly number[]): void {
		registers.forEach((value, register) => {
			if (register !== SSG_MIXER) this.values.set(register, value);
		});
		for (let bit = 0; bit < 6; bit++) {
			this.values.set(SPLIT_MIXER + bit, (registers[SSG_MIXER]! >> bit) & 1);
		}
	}

	snapshot(): Record<number, number> {
		return Object.fromEntries([...this.values].sort(([left], [right]) => left - right));
	}
}

function expectedSnapshots(frames: readonly Ym2203Frame[]): Record<number, number>[] {
	const registers = new ChipRegisters();
	return frames.map(({ fmWrites, ssgRegisters }) => {
		for (const { register, value } of fmWrites) {
			if (register !== 0x2d) registers.write(register, value);
		}
		registers.writeSsg(ssgRegisters);
		return registers.snapshot();
	});
}

function expectReplay(capture: TsfmCapture, passes = 3): void {
	const tape = new TsfmTape(tsfmChunks(capture, settings));
	capture.chips.forEach((frames, chip) => {
		const expected = expectedSnapshots(frames);
		const played = new ChipRegisters();
		const loopLength = frames.length - capture.loopFrame;
		for (let frame = 0; frame < frames.length + passes * loopLength; frame++) {
			for (const { register, value } of tape.playFrame(chip)) played.write(register, value);
			const source =
				frame < frames.length
					? frame
					: capture.loopFrame + ((frame - frames.length) % loopLength);
			expect(played.snapshot(), `chip ${chip} frame ${frame}`).toMatchObject(
				expected[source]!
			);
		}
	});
}

async function captureSongs(count: number): Promise<TsfmCapture> {
	const songs = await makeYm2203Songs(count);
	playNote(songs[0]!);
	playNote(songs[0]!, SSG_CHANNEL, 2);
	if (count > 1) playNote(songs[1]!, 1);
	return captureYm2203Chips(splitChipParts(makeYm2203Project(songs)), { modules });
}

describe('TurboSound FM tape', () => {
	it.each([1, 2])('replays the registers of %i YM2203 through the loop', async (count) => {
		const capture = await captureSongs(count);
		expect(capture.chips).toHaveLength(count);
		expect(capture.chips[0]![0]!.fmWrites).toContainEqual({ register: KEY, value: 0xf0 });
		expectReplay(capture);
	});

	it('keeps a locked pitch block', async () => {
		const songs = await makeYm2203Songs();
		playNote(songs[0]!);
		const project = makeYm2203Project(songs, [makeOpnInstrument({ block: 6 })]);
		const capture = await captureYm2203Chips(splitChipParts(project), { modules });
		const pitch = capture.chips[0]![0]!.fmWrites.find(({ register }) => register === 0xa4)!;
		expect(pitch.value >> 3).toBe(6);
		expectReplay(capture);
	});

	it('restores the registers of a mid-song loop point', () => {
		const csm = [
			{ register: 0x24, value: 0x80 },
			{ register: 0x25, value: 2 },
			{ register: 0x27, value: 0x81 },
			{ register: 0xad, value: 0x22 },
			{ register: 0xa9, value: 0x69 }
		];
		const frames = Array.from({ length: 200 }, (_, index) =>
			ssgFrame(
				{
					0: index % 16,
					1: index >> 6,
					6: index >> 3,
					7: index < 100 ? 0x38 : 0x07,
					8: 15 - (index % 16),
					11: index >> 2,
					13: 10
				},
				[
					...(index === 20 ? csm : []),
					...(index === 150 ? [{ register: 0x27, value: 0x40 }] : []),
					...(index % 40 === 0
						? [
								{ register: 0x4c, value: index >> 2 },
								{ register: KEY, value: 0xf0 }
							]
						: [])
				]
			)
		);
		expectReplay({ chips: [frames, frames.slice().reverse()], loopFrame: 57 });
	});

	it('stops at the end without a loop', async () => {
		const capture = await captureSongs(1);
		const tape = new TsfmTape(tsfmChunks(capture, { ...settings, loop: false }));
		for (let frame = 0; frame < capture.chips[0]!.length; frame++) tape.playFrame(0);
		for (let frame = 0; frame < 100; frame++) expect(tape.playFrame(0)).toEqual([]);
	});

	it('packs repeated phrases', () => {
		const phrase = Array.from({ length: 64 }, (_, index) =>
			ssgFrame({ 0: (index * 37) & 0xff, 8: index & 15 })
		);
		const size = (repeats: number) => {
			const chips = [Array.from({ length: repeats }, () => phrase).flat()];
			return tsfmChunks({ chips, loopFrame: 0 }, settings).reduce(
				(total, { data }) => total + data.length,
				0
			);
		};
		expect(size(20) - size(2)).toBeLessThan(100);
	});

	it('starts the player with the chosen border, screen and meters', () => {
		const capture = { chips: [[ssgFrame()]], loopFrame: 0 };
		const settingBytes = (patch: Partial<TapExportSettings>) => [
			...tsfmChunks(capture, { ...settings, ...patch })[0]!.data.slice(0x186, 0x189)
		];
		expect(settingBytes({ border: 2 })).toEqual([2, 0, 1]);
		expect(settingBytes({ message: 'Hello', meters: false })).toEqual([0, 1, 0]);

		const screen = { name: 'pic.scr', bytes: new Uint8Array(6912).fill(0xaa) };
		const tap = Buffer.from(buildTsfmTap(capture, { ...settings, screen }, 'demo'));
		expect(tap.includes(Buffer.from(screen.bytes))).toBe(true);
		const jump = Buffer.from([0xc3, TSFM_PLAYER_ENTRY & 0xff, TSFM_PLAYER_ENTRY >> 8]);
		expect(tap.indexOf(jump)).toBeGreaterThan(LOADER_ENTRY_PATCH);
	});

	it('continues a channel longer than a page in the next pages', () => {
		const capture = { chips: [noiseFrames(20000)], loopFrame: 15000 };
		const chunks = tsfmChunks(capture, settings);
		expect(chunks.length).toBeGreaterThan(2);
		for (const { address, data } of chunks) {
			expect(address + data.length).toBeLessThanOrEqual(0x10000);
		}
		expectReplay(capture, 2);
	});

	it('refuses a song that does not fit the memory', () => {
		const chips = [noiseFrames(40000), noiseFrames(40000)];
		expect(() => tsfmChunks({ chips, loopFrame: 0 }, settings)).toThrow(
			/The packed song needs \d+ bytes; a TurboSound FM tape holds 112056/
		);
	});
});
