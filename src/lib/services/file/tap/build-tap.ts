import { decodeBase64 } from './binary';
import { packAymax, type AymaxImage } from './aymax/pack';
import { aymaxEntry, aymaxProgram, selectAymaxEngine } from './aymax/engine';
import { convertTaym } from './aymax/convert';
import type { Taym } from '../taym/model';
import {
	packPsgBanks,
	playbackFrames,
	psgHardwareBank,
	psgLoopPoint,
	registersAtLoop,
	type PsgLoopPoint
} from './psg/pack-psg';
import { parsePsg } from './aymax/assets';
import { borderColor, screenMessage, ZX_SCREEN_BYTES, type TapExportSettings } from './tap-settings';
import type { TsfmCapture } from './tsfm/capture-ym2203';
import { TSFM_PLAYER_ENTRY, tsfmChunks } from './tsfm/tsfm-program';
import { psgPlayerBase64 } from './z80/player-bins';
import { assembleTap, noPage, type TapeChunk } from './zx-program';

const PLAYER_ORIGIN = 0x8000;
const PLAYER_ENTRY = 0x8005;
const PAGE_WINDOW = 0xc000;
const PSG_BANK_SLOTS = 6;
const LOOP_CHIP0 = 0x2f9;
const LOOP_CHIP1 = 0x30d;
const psgPlayer = decodeBase64(psgPlayerBase64);

export function buildPsgTap(
	psg: Uint8Array,
	settings: TapExportSettings,
	name: string,
	secondPsg?: Uint8Array,
	loopFrame = 0
): Uint8Array {
	const banks = packChecked(psg, 0, loopFrame);
	const secondBanks = secondPsg ? packChecked(secondPsg, banks.length, loopFrame) : [];
	if (banks.length + secondBanks.length > PSG_BANK_SLOTS) {
		throw new Error(
			`Packed PSG needs ${banks.length + secondBanks.length} banks; a 128K tape holds ${PSG_BANK_SLOTS}`
		);
	}
	const message = screenMessage(settings);
	const player = psgPlayer.slice();
	player[0] = borderColor(settings);
	player[1] = settings.screen || message ? 1 : 0;
	player[2] = settings.loop ? 1 : 0;
	player[3] = secondPsg ? 2 : 1;
	player[4] = banks.length;
	writeLoopRecord(player, LOOP_CHIP0, loopPointFor(banks, 0, loopFrame));
	if (secondPsg) writeLoopRecord(player, LOOP_CHIP1, loopPointFor(secondBanks, banks.length, loopFrame));
	const chunks: TapeChunk[] = [];
	if (settings.screen) chunks.push(screenChunk(settings.screen.bytes));
	chunks.push({ page: noPage(), address: PLAYER_ORIGIN, data: player });
	[...banks, ...secondBanks].forEach((bank, index) => {
		chunks.push({ page: psgHardwareBank(index), address: PAGE_WINDOW, data: bank });
	});
	return assembleTap(name, chunks, PLAYER_ENTRY, borderColor(settings), message);
}

function packChecked(psg: Uint8Array, firstBank: number, loopFrame: number): Uint8Array[] {
	const banks = packPsgBanks(psg, undefined, firstBank);
	assertPsgPlayback(psg, banks, firstBank, loopFrame);
	return banks;
}

function loopPointFor(banks: readonly Uint8Array[], firstBank: number, loopFrame: number): PsgLoopPoint {
	return psgLoopPoint(placedBanks(banks, firstBank), loopFrame, firstBank);
}

function writeLoopRecord(player: Uint8Array, offset: number, point: PsgLoopPoint): void {
	const address = PAGE_WINDOW + point.offset;
	const resume = PAGE_WINDOW + point.resume;
	player[offset] = point.wait;
	player[offset + 1] = address & 0xff;
	player[offset + 2] = (address >> 8) & 0xff;
	player[offset + 3] = point.bank;
	player[offset + 4] = point.repeat;
	player[offset + 5] = resume & 0xff;
	player[offset + 6] = (resume >> 8) & 0xff;
	player.set(point.registers, offset + 7);
}

function placedBanks(banks: readonly Uint8Array[], firstBank: number): Uint8Array[] {
	const slots: Uint8Array[] = [];
	for (let index = 0; index < firstBank + banks.length; index++) slots.push(new Uint8Array());
	banks.forEach((bank, index) => {
		slots[firstBank + index] = bank;
	});
	return slots;
}

export function buildAymaxTap(taym: Taym, settings: TapExportSettings, name: string, loopFrame: number): Uint8Array {
	const message = screenMessage(settings);
	const streams = convertTaym(taym);
	const loop = settings.loop ? Math.max(0, Math.min(loopFrame, streams.psg.length / 16 - 1)) : 0;
	const image = packAymax(streams.psg, streams.events, streams.samples, streams.wavetables, loop);
	const engine = selectAymaxEngine(image.kernelMask);
	const program = aymaxProgram(engine, {
		packBank: image.packBank,
		packOffset: image.packOffset,
		border: borderColor(settings),
		loop: settings.loop,
		noiseBorder: settings.noiseBorder,
		clearScreen: !settings.screen && !message
	});
	const chunks: TapeChunk[] = [];
	if (settings.screen) chunks.push(screenChunk(settings.screen.bytes));
	pushAymaxData(chunks, image, program);
	return assembleTap(name, chunks, aymaxEntry(engine), borderColor(settings), message);
}

export function buildTsfmTap(capture: TsfmCapture, settings: TapExportSettings, name: string): Uint8Array {
	const chunks = tsfmChunks(capture, settings);
	if (settings.screen) chunks.unshift(screenChunk(settings.screen.bytes));
	return assembleTap(name, chunks, TSFM_PLAYER_ENTRY, borderColor(settings), screenMessage(settings));
}

function pushAymaxData(chunks: TapeChunk[], image: AymaxImage, program: Uint8Array): void {
	const packInAssets = image.packBank === 4 || image.packBank === 6;
	const assetsNeeded = packInAssets || image.sampleCount > 0 || image.wavetableCount > 0;
	if (!packInAssets) {
		chunks.push({
			page: 0,
			address: PAGE_WINDOW,
			data: image.pack.subarray(0, Math.min(image.pack.length, 16384))
		});
		if (image.pack.length > 16384) {
			chunks.push({ page: 1, address: PAGE_WINDOW, data: image.pack.subarray(16384) });
		}
	}
	if (assetsNeeded) {
		const banks = [4, 6];
		image.assetUsed.forEach((used, index) => {
			if (used <= 0) return;
			const bank = image.assetBanks[index];
			if (!bank) return;
			chunks.push({
				page: banks[index] ?? 4,
				address: PAGE_WINDOW,
				data: bank.subarray(0, used)
			});
		});
	}
	chunks.push({ page: noPage(), address: PLAYER_ORIGIN, data: program });
}

function screenChunk(bytes: Uint8Array): TapeChunk {
	if (bytes.length !== ZX_SCREEN_BYTES) {
		throw new Error(`ZX screen must be ${ZX_SCREEN_BYTES} bytes`);
	}
	return { page: noPage(), address: 0x4000, data: bytes };
}

function assertPsgPlayback(psg: Uint8Array, banks: readonly Uint8Array[], firstBank = 0, loopFrame = 0): void {
	const slots = placedBanks(banks, firstBank);
	const source = parsePsg(psg);
	const resumed = registersAtLoop(slots, loopFrame, firstBank);
	for (let register = 0; register < 13; register++) {
		if ((resumed[register] ?? 0) !== (source[loopFrame]?.[register] ?? 0)) {
			throw new Error(`PSG loop frame ${loopFrame} mismatches register ${register}`);
		}
	}
	const loopEnvelope = source[loopFrame]?.[13] ?? 0xff;
	if (loopEnvelope !== 0xff && resumed[13] !== loopEnvelope) {
		throw new Error(`PSG loop frame ${loopFrame} mismatches the envelope`);
	}
	const played = playbackFrames(slots, firstBank);
	if (played.length !== source.length) {
		throw new Error(`PSG player unpacked ${played.length} frames from ${source.length}`);
	}
	for (let frame = 0; frame < source.length; frame++) {
		for (let register = 0; register < 13; register++) {
			if ((played[frame]![register] ?? 0) !== (source[frame]![register] ?? 0)) {
				throw new Error(`PSG player mismatch at frame ${frame} register ${register}`);
			}
		}
		const envelope = source[frame]![13] ?? 0xff;
		if (envelope !== 0xff && played[frame]![13] !== envelope) {
			throw new Error(`PSG player envelope mismatch at frame ${frame}`);
		}
	}
}
