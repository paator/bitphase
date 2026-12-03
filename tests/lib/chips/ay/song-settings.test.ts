import { describe, expect, it } from 'vitest';
import { ayIsYmChip, ayStereoSettings } from '@/lib/chips/ay/song-settings';
import { Song } from '@/lib/models/song';

const AY_CLOCK = 1773400;

describe('AY song settings', () => {
	it('defaults to ABC stereo without ST mixing', () => {
		expect(ayStereoSettings(new Song())).toEqual({ stMixing: false, stereoLayout: 'ABC' });
	});

	it('reads ST mixing and the stereo layout from the song', () => {
		const song = new Song();
		song.setSetting('stMixing', true);
		song.setSetting('stereoLayout', 'ACB');

		expect(ayStereoSettings(song)).toEqual({ stMixing: true, stereoLayout: 'ACB' });
	});

	it('treats YM variant, ST mixing, or a 2 MHz clock as a YM chip', () => {
		const ay = new Song();
		ay.chipVariant = 'AY';
		expect(ayIsYmChip(ay, AY_CLOCK)).toBe(false);

		const ym = new Song();
		ym.chipVariant = 'YM';
		expect(ayIsYmChip(ym, AY_CLOCK)).toBe(true);

		const st = new Song();
		st.setSetting('stMixing', true);
		expect(ayIsYmChip(st, AY_CLOCK)).toBe(true);

		const fast = new Song();
		fast.chipFrequency = 2_000_000;
		expect(ayIsYmChip(fast, AY_CLOCK)).toBe(true);
	});
});
