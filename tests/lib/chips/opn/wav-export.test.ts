import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { FileSystemResourceLoader } from '../../../../cli/resource-loader-node';
import { OPNChipRenderer } from '@/lib/chips/opn/renderer';
import { makeOpnInstrument, makeOpnProject, makeOpnSong } from '../../../helpers/opn-project';

const renderer = () =>
	new OPNChipRenderer(new FileSystemResourceLoader(path.join(process.cwd(), 'public')));

function peakOf(samples: Float32Array): number {
	return samples.reduce((peak, sample) => Math.max(peak, Math.abs(sample)), 0);
}

describe('OPN wav export', () => {
	it('renders sound on both sides', async () => {
		const [left, right] = await renderer().render(makeOpnProject([makeOpnSong([0])]), 0);
		expect(left!.length).toBe((4 - 1) * (44100 / 50));
		expect(peakOf(left!)).toBeGreaterThan(0.05);
		expect(right).toEqual(left);
	});

	it('follows the FM level setting', async () => {
		const renderAt = async (fmLevel: number) => {
			const song = makeOpnSong([0]);
			song.setSetting('fmLevel', fmLevel);
			const [left] = await renderer().render(makeOpnProject([song]), 0);
			return peakOf(left!);
		};
		expect((await renderAt(50)) / (await renderAt(100))).toBeCloseTo(0.5, 3);
		expect(await renderAt(0)).toBe(0);
	});

	it('holds notes above a locked block at its highest pitch', async () => {
		const renderIn = async (block: number | null) => {
			const project = makeOpnProject([makeOpnSong([0])], [makeOpnInstrument({ block })]);
			return (await renderer().render(project, 0))[0]!;
		};
		expect(await renderIn(0)).not.toEqual(await renderIn(null));
		expect(await renderIn(4)).toEqual(await renderIn(null));
	});

	it('splits the three FM channels', async () => {
		const stems = await renderer().render(makeOpnProject([makeOpnSong([1])]), 0, undefined, {
			separateChannels: true
		});
		expect(stems).toHaveLength(3);
		stems.forEach((stem, channel) => {
			if (channel === 1) expect(peakOf(stem)).toBeGreaterThan(0.01);
			else expect(peakOf(stem)).toBeLessThan(0.005);
		});
	});
});
