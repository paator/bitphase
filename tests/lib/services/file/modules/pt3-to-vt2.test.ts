import { describe, expect, it } from 'vitest';
import { convertPT3ToVT2 } from '@/lib/services/file/modules/pt3-to-vt2';
import { isPt3Song } from '@/lib/chips/ay/pt3-compatibility';
import { convertVT2String, loadPT3File } from '@/lib/services/file/modules/vt-converter';

function signedNoiseByte(offset: number): number {
	const bits = offset < 0 ? (offset + 32) & 0x1f : offset & 0x1f;
	return (bits << 1) | 1;
}

function minimalPt3(sampleTicks: number[][]): Uint8Array {
	const data = new Uint8Array(0x200);
	const magic = 'ProTracker 3.6';
	for (let i = 0; i < magic.length; i++) data[i] = magic.charCodeAt(i);
	data[0x64] = 3;
	data[0xc9] = 0xff;

	const sampleAt = 0x100;
	data[0x6b] = sampleAt & 0xff;
	data[0x6c] = sampleAt >> 8;
	data[sampleAt] = 0;
	data[sampleAt + 1] = sampleTicks.length;
	sampleTicks.forEach((tick, index) => {
		const off = sampleAt + 2 + index * 4;
		tick.forEach((byte, byteIndex) => {
			data[off + byteIndex] = byte;
		});
	});
	return data;
}

describe('PT3 sample noise and envelope offset', () => {
	it('sign-extends the 5-bit offset before writing the VT2 sample', () => {
		const volumeAndMix = 0x0f;
		const pt3 = minimalPt3([
			[signedNoiseByte(4), volumeAndMix, 0, 0],
			[signedNoiseByte(15), volumeAndMix, 0, 0],
			[signedNoiseByte(-1), volumeAndMix, 0, 0],
			[signedNoiseByte(-4), volumeAndMix, 0, 0],
			[signedNoiseByte(-16), volumeAndMix, 0, 0]
		]);

		const vt2 = convertPT3ToVT2(pt3.buffer);
		const sample = vt2.split('[Sample1]')[1]?.split('[Sample2]')[0]?.trim().split('\n') ?? [];

		expect(sample).toEqual([
			'TN. +000_ +04_ F_ L',
			'TN. +000_ +0F_ F_',
			'TN. +000_ -01_ F_',
			'TN. +000_ -04_ F_',
			'TN. +000_ -10_ F_'
		]);

		const project = convertVT2String(vt2);
		const instrument = project.instruments.find((entry) => entry.id === '01');
		expect(instrument?.macros?.noiseAdd?.values).toEqual([4, 15, -1, -4, -16]);
		expect(instrument?.macros?.envelopeAdd?.values).toEqual([4, 15, -1, -4, -16]);
	});
});

it('marks a single-module PT3 import as a .pt3 module', async () => {
	const buffer = minimalPt3([]).buffer;
	const project = await loadPT3File({ arrayBuffer: async () => buffer } as File);
	expect(isPt3Song(project.songs[0])).toBe(true);
});

describe('PT3 slide operands that do not fit the pattern cell', () => {
	function firstCommand(opcode: number, delay: number, step: number): string {
		const pt3 = minimalPt3([]);
		const patternsAt = 0x110;
		const streamsAt = 0x120;
		pt3.set([0, 0xff], 0xc9);
		pt3.set([patternsAt & 0xff, patternsAt >> 8], 0x67);
		const command = [opcode, 0x50, delay, step & 0xff, (step >> 8) & 0xff];
		const streams = [[...command, 0], [0xd0], [0xd0]];
		let at = streamsAt;
		streams.forEach((stream, channel) => {
			pt3.set([at & 0xff, at >> 8], patternsAt + channel * 2);
			pt3.set(stream, at);
			at += stream.length;
		});
		const line = convertPT3ToVT2(pt3.buffer).split('[Pattern0]')[1]!.trim().split('\n')[0]!;
		return line.split('|')[2]!.split(' ')[2]!;
	}

	it.each([
		{ opcode: 8, delay: 0, step: -0x100, cell: 'A...' },
		{ opcode: 8, delay: 1, step: 0x104, cell: '91.4' },
		{ opcode: 1, delay: 1, step: 0x23, cell: '1123' },
		{ opcode: 1, delay: 20, step: 4, cell: '1F.4' }
	])('writes command $opcode, delay $delay, step $step as $cell', (item) => {
		expect(firstCommand(item.opcode, item.delay, item.step)).toBe(item.cell);
	});

	it('keeps an envelope slide with an empty delay and step as a stop command', () => {
		const project = convertVT2String(
			'[Module]\nVersion=3.6\nPlayOrder=L0\n\n[Pattern0]\n....|..|--- .... A...|--- .... ....|--- .... ....\n'
		);
		expect(project.songs[0]!.patterns[0]!.channels[0]!.rows[0]!.effects[0]).toMatchObject({
			effect: 10,
			delay: 0,
			parameter: 0
		});
	});
});
