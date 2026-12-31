import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { FileSystemResourceLoader } from '../../../../cli/resource-loader-node';
import { OPLLChipRenderer } from '@/lib/chips/opll/renderer';
import { Effect, type Song } from '@/lib/models/song';
import { makeOpllProject, makeOpllSong } from '../../../helpers/opll-project';

const renderer = () =>
	new OPLLChipRenderer(new FileSystemResourceLoader(path.join(process.cwd(), 'public')));

function peakOf(samples: Float32Array): number {
	return samples.reduce((peak, sample) => Math.max(peak, Math.abs(sample)), 0);
}

describe('OPLL wav export', () => {
	it('renders sound on both sides', async () => {
		const [left, right] = await renderer().render(
			makeOpllProject([makeOpllSong(false, [0])]),
			0
		);
		expect(left!.length).toBe((4 - 1) * (44100 / 50));
		expect(peakOf(left!)).toBeGreaterThan(0.05);
		expect(right).toEqual(left);
	});

	it.each([
		{ drumMode: false, channelCount: 9, played: 8 },
		{ drumMode: true, channelCount: 11, played: 6 },
		{ drumMode: true, channelCount: 11, played: 10 }
	])(
		'splits $channelCount channels, with sound only on channel $played',
		async ({ drumMode, channelCount, played }) => {
			const stems = await renderer().render(
				makeOpllProject([makeOpllSong(drumMode, [played])]),
				0,
				undefined,
				{ separateChannels: true }
			);
			expect(stems).toHaveLength(channelCount);
			stems.forEach((stem, channel) => {
				if (channel === played) expect(peakOf(stem)).toBeGreaterThan(0.01);
				else expect(peakOf(stem)).toBeLessThan(0.005);
			});
		}
	);

	it('plays FM 7 on the bass drum channel after E400', async () => {
		const switched = makeOpllSong(true, [6]);
		switched.patterns[0]!.channels[0]!.rows[0]!.effects = [new Effect('E'.charCodeAt(0), 4, 0)];
		const render = (song: Song) =>
			renderer().render(makeOpllProject([song]), 0, undefined, { separateChannels: true });
		const stems = await render(switched);
		const nineFm = await render(makeOpllSong(false, [6]));
		expect(stems).toHaveLength(11);
		expect(peakOf(stems[6]!)).toBeCloseTo(peakOf(nineFm[6]!), 2);
		expect(peakOf(stems[7]!)).toBeLessThan(0.005);
	});

	it('puts drums of the drums patch in the stem of the channel that plays them', async () => {
		const DRUMS_PATCH = 16;
		const stems = await renderer().render(
			makeOpllProject([makeOpllSong(false, [6])], DRUMS_PATCH),
			0,
			undefined,
			{ separateChannels: true }
		);
		expect(stems).toHaveLength(9);
		stems.forEach((stem, channel) => {
			if (channel === 6) expect(peakOf(stem)).toBeGreaterThan(0.01);
			else expect(peakOf(stem)).toBeLessThan(0.005);
		});
	});
});
