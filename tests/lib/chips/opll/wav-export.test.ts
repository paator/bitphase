import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { FileSystemResourceLoader } from '../../../../cli/resource-loader-node';
import { OPLLChipRenderer } from '@/lib/chips/opll/renderer';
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
});
