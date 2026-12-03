import { describe, expect, it } from 'vitest';
import { buildChipConfiguration } from '@/lib/services/file/chip-configuration';
import {
	matchesNsfChipPolicy,
	resolveNsfSongIndices
} from '@/lib/services/file/nes/nsf-chip-policy';

describe('NSF chip policy', () => {
	it('allows one NES song, one AY song, or one of each', () => {
		expect(matchesNsfChipPolicy(buildChipConfiguration(['nes']))).toBe(true);
		expect(matchesNsfChipPolicy(buildChipConfiguration(['ay']))).toBe(true);
		expect(matchesNsfChipPolicy(buildChipConfiguration(['ay', 'nes']))).toBe(true);
	});

	it('rejects a second song of either chip and any other chip', () => {
		expect(matchesNsfChipPolicy(buildChipConfiguration(['nes', 'nes']))).toBe(false);
		expect(matchesNsfChipPolicy(buildChipConfiguration(['ay', 'ay']))).toBe(false);
		expect(matchesNsfChipPolicy(buildChipConfiguration(['nes', 'saa']))).toBe(false);
		expect(matchesNsfChipPolicy(buildChipConfiguration([]))).toBe(false);
	});

	it('names the allowed songs by index', () => {
		expect(resolveNsfSongIndices([{ chipType: 'ay' }, { chipType: 'nes' }] as never)).toEqual({
			nesIndex: 1,
			ayIndex: 0
		});
	});
});
