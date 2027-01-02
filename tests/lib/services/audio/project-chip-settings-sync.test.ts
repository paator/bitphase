import { describe, expect, it } from 'vitest';
import type { AudioService } from '@/lib/services/audio/audio-service';
import { ChipSettingsRegistry } from '@/lib/services/audio/chip-settings';
import { syncProjectChipSettingsToAudio } from '@/lib/services/audio/project-chip-settings-sync';
import { addSong, makeYm2203Songs } from '../../../helpers/ym2203-project';

describe('syncProjectChipSettingsToAudio', () => {
	it('keeps the clock of an AY apart from the SSG of a YM2203', async () => {
		const songs = await addSong('ay', await makeYm2203Songs());
		const chipSettings = new ChipSettingsRegistry();

		syncProjectChipSettingsToAudio({ chipSettings } as unknown as AudioService, songs, {});

		expect(chipSettings.forScope('ay').get('chipFrequency')).toBe(songs[1]!.chipFrequency);
		expect(chipSettings.forScope('ym2203/ssg').get('chipFrequency')).toBe(1_750_000);
	});
});
