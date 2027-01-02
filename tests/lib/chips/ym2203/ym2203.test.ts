import { describe, expect, it } from 'vitest';
import { PT3_MODE_SETTING } from '@/lib/chips/ay/song-settings';
import { getPt3CompatibilityIssues } from '@/lib/chips/ay/pt3-compatibility';
import { linkedSettingUpdates, syncLinkedSettings } from '@/lib/chips/composite/linked-settings';
import { getChipByType } from '@/lib/chips/registry';
import { resolveFmTuningTable } from '@/lib/chips/ymfm/tuning';
import { generate12TETTuningTable } from '@/lib/models/pt3/tuning-tables';
import { Table } from '@/lib/models/project';
import type { Song } from '@/lib/models/song';
import { virtualChannelRolesFor } from '@/lib/models/virtual-channels';
import type { AudioService } from '@/lib/services/audio/audio-service';
import { ChipSettingsRegistry } from '@/lib/services/audio/chip-settings';
import { syncProjectChipSettingsToAudio } from '@/lib/services/audio/project-chip-settings-sync';
import { splitChipParts } from '@/lib/services/file/split-chip-parts';
import { FileImportService } from '@/lib/services/file/project/file-import';
import { VirtualChannelService } from '@/lib/services/pattern/virtual-channel-service';
import { OPN_CSM_ROLE, OPN_OPERATOR_ROLES } from '../../../../public/opn/opn-constants.js';
import {
	addSong,
	makeYm2203Project,
	makeYm2203Songs,
	playNote,
	SSG_CHANNEL
} from '../../../helpers/ym2203-project';

const AY = getChipByType('ay')!;

async function makeYm2203() {
	const [song] = await makeYm2203Songs();
	return { song: song!, fm: song!.part('fm')!, ssg: song!.part('ssg')! };
}

describe('YM2203 settings', () => {
	it('run the SSG at half the clock, in tune with the FM', async () => {
		const { fm, ssg } = await makeYm2203();
		expect(fm.chipFrequency).toBe(3_500_000);
		expect(ssg.chipFrequency).toBe(1_750_000);
		expect(fm.tuningTable).toEqual(resolveFmTuningTable(440));
		expect(ssg.tuningTable).toEqual(generate12TETTuningTable(1_750_000, 440));
	});

	it('follow the first YM2203 when a second one is added', async () => {
		const songs = await makeYm2203Songs();
		songs[0]!.part('fm')!.chipFrequency = 4_000_000;
		syncLinkedSettings(songs);
		const [, second] = await addSong('ym2203', songs);
		const ssg = second!.part('ssg')!;
		expect(second!.part('fm')!.chipFrequency).toBe(4_000_000);
		expect(ssg.chipFrequency).toBe(2_000_000);
		expect(ssg.tuningTable).toEqual(generate12TETTuningTable(2_000_000, 440));
	});

	it('pass the clock one way and the A4 tuning both ways', async () => {
		const { song, fm, ssg } = await makeYm2203();
		expect(linkedSettingUpdates(song, fm, 'chipFrequency', 4_000_000)).toEqual([
			{ setup: ssg, key: 'chipFrequency', value: 2_000_000 }
		]);
		expect(linkedSettingUpdates(song, ssg, 'chipFrequency', 2_000_000)).toEqual([]);
		expect(linkedSettingUpdates(song, fm, 'a4TuningHz', 432)).toEqual([
			{ setup: ssg, key: 'a4TuningHz', value: 432 }
		]);
		expect(linkedSettingUpdates(song, ssg, 'a4TuningHz', 432)).toEqual([
			{ setup: fm, key: 'a4TuningHz', value: 432 }
		]);
		expect(linkedSettingUpdates(song, fm, 'fmLevel', 50)).toEqual([]);
	});

	it('offer the AY settings on the SSG except chip type, ST mixing and PT3 mode', async () => {
		const { ssg } = await makeYm2203();
		const settings = ssg.getSchema()!.settings!;
		const ayKeys = AY.schema.settings!.map(({ key }) => key);
		expect(settings.map(({ key }) => key)).toEqual(
			ayKeys.filter((key) => key !== 'chipVariant' && key !== 'stMixing')
		);
		expect(settings.filter(({ hidden }) => hidden).map(({ key }) => key)).toEqual([
			PT3_MODE_SETTING
		]);
		expect(settings.filter(({ readOnly }) => readOnly).map(({ key }) => key)).toEqual([
			'chipFrequency'
		]);
		const tuning = settings.find(({ key }) => key === 'tuningTableIndex')!;
		const ayTuning = AY.schema.settings!.find(({ key }) => key === 'tuningTableIndex')!;
		expect(tuning.options).toEqual(ayTuning.options);
	});

	it('keep the SSG a YM without ST mixing, whatever is set or loaded', async () => {
		const { song, ssg } = await makeYm2203();
		const fixed = { chipVariant: 'YM', stMixing: false };
		ssg.setSetting('stMixing', true);
		ssg.setSetting('chipVariant', 'AY');
		expect(ssg).toMatchObject(fixed);

		const saved = JSON.parse(JSON.stringify(makeYm2203Project([song])));
		Object.assign(saved.songs[0].parts[1], {
			chipVariant: 'AY',
			stMixing: true,
			stereoLayout: 'ACB'
		});
		const { songs } = FileImportService.reconstructFromJson(
			JSON.stringify(saved),
			getChipByType
		);
		const expected = { ...fixed, stereoLayout: 'ACB', chipFrequency: 1_750_000 };
		expect(songs[0]!.part('ssg')).toMatchObject(expected);
		expect(splitChipParts(makeYm2203Project(songs)).songs[1]).toMatchObject(expected);

		const chipSettings = new ChipSettingsRegistry();
		syncProjectChipSettingsToAudio({ chipSettings } as unknown as AudioService, songs, {});
		const audio = chipSettings.forScope('ym2203/ssg');
		expect(audio.get('chipVariant')).toBe('YM');
		expect(audio.get('stMixing')).toBe(false);
	});

	it('block PT3 mode while the project has a YM2203', async () => {
		const issues = (songs: Song[]) =>
			getPt3CompatibilityIssues({
				songs,
				patterns: songs.map(({ patterns }) => patterns),
				patternOrder: [0],
				instruments: [],
				tables: [new Table(0, [], 0, 'Table 1')],
				settings: {}
			});
		const { song } = await makeYm2203();
		const [ay] = await addSong('ay');
		const blocked = issues([song]);
		expect(blocked).toHaveLength(1);
		expect(issues([ay!, song])).toEqual(blocked);
		expect(issues([ay!])).not.toEqual(blocked);
	});
});

describe('YM2203 projects', () => {
	it('keep their parts, settings and patterns in a file', async () => {
		const songs = await makeYm2203Songs(2);
		const [song] = songs;
		song!.part('ssg')!.setSetting('stereoLayout', 'ACB');
		playNote(song!);
		playNote(song!, SSG_CHANNEL, 2);
		song!.patterns[0]!.patternRows[0]!.envelopeValue = 0x123;

		const [loaded, second] = FileImportService.reconstructFromJson(
			JSON.stringify(makeYm2203Project(songs)),
			getChipByType
		).songs;

		expect(second!.setups).toHaveLength(2);
		expect(loaded!.part('fm')!.chipFrequency).toBe(3_500_000);
		expect(loaded!.part('ssg')!.chipFrequency).toBe(1_750_000);
		expect(loaded!.part('ssg')!.getSetting('stereoLayout')).toBe('ACB');
		expect(JSON.parse(JSON.stringify(loaded!.patterns))).toEqual(
			JSON.parse(JSON.stringify(song!.patterns))
		);
	});
});

describe('YM2203 extended channel 3', () => {
	const FM3 = 2;
	const FM3_ROLES = [...OPN_OPERATOR_ROLES, OPN_CSM_ROLE];
	const schema = getChipByType('ym2203')!.schema;
	const roleIds = (channel: number, column = 0) =>
		virtualChannelRolesFor(schema.virtualChannelRoles, channel, column).map(({ id }) => id);

	it('offers operator and CSM roles on FM 3 only, and timer notes on the SSG only', () => {
		expect(roleIds(FM3)).toEqual(FM3_ROLES);
		expect(roleIds(FM3, 1)).toEqual(FM3_ROLES.slice(1));
		expect(roleIds(0)).toEqual([]);
		expect(roleIds(SSG_CHANNEL)).toEqual(['timer']);
	});

	it('splits FM 3 into four operators and CSM, and keeps them in a file', async () => {
		const [song] = await makeYm2203Songs();
		let added = 0;
		for (;;) {
			const change = VirtualChannelService.addVirtualChannel(song!, FM3, song!.patterns);
			if (!change) break;
			song!.virtualChannelMap = change.updatedMap;
			song!.patterns = change.updatedPatterns;
			added++;
		}
		expect(1 + added).toBe(FM3_ROLES.length);
		const roles = { ...FM3_ROLES };
		song!.virtualChannelRoles = { [FM3]: roles };
		playNote(song!, FM3 + added);

		const [loaded] = FileImportService.reconstructFromJson(
			JSON.stringify(makeYm2203Project([song!])),
			getChipByType
		).songs;
		expect(loaded!.virtualChannelMap).toEqual({ [FM3]: 1 + added });
		expect(loaded!.virtualChannelRoles).toEqual({ [FM3]: roles });
		expect(loaded!.patterns[0]!.channels[FM3 + added]!.rows[0]!.instrument).toBe(1);

		const [fm, ssg] = splitChipParts(makeYm2203Project([loaded!])).songs;
		expect(fm!.virtualChannelRoles).toEqual({ [FM3]: roles });
		expect(ssg!.virtualChannelRoles).toEqual({});
	});
});
