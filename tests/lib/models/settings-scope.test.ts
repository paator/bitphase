import { describe, expect, it } from 'vitest';
import { groupBySettingsScope, settingsScopesOf } from '@/lib/models/settings-scope';
import { Song } from '@/lib/models/song';
import { HistoryClone } from '@/lib/services/history/history-clone';
import { addSong, makeYm2203Songs } from '../../helpers/ym2203-project';

describe('settings scope', () => {
	it('is the chip type for a chip without parts', async () => {
		expect(settingsScopesOf(await addSong('ay'))).toEqual(['ay']);
		expect(settingsScopesOf([new Song()])).toEqual([]);
	});

	it('is shared by the same part of every chip of a type', async () => {
		const [first, second] = await makeYm2203Songs(2);
		expect(settingsScopesOf([first!])).toEqual(['ym2203/fm', 'ym2203/ssg']);
		expect(settingsScopesOf([second!])).toEqual(settingsScopesOf([first!]));
	});

	it('groups setups in project order and skips songs without a chip', async () => {
		const [first, second, ay] = await addSong('ay', await makeYm2203Songs(2));
		const groups = groupBySettingsScope([first!, ay!, new Song(), second!]);
		expect(groups.map(({ setups }) => setups)).toEqual([
			[first!.part('fm'), second!.part('fm')],
			[first!.part('ssg'), second!.part('ssg')],
			[ay]
		]);
		expect(groups.map(({ chipType }) => chipType)).toEqual(['opn', 'ay', 'ay']);
	});

	it('survives undo and redo', async () => {
		const [song] = await makeYm2203Songs();
		expect(settingsScopesOf([HistoryClone.song(song!)])).toEqual(settingsScopesOf([song!]));
	});
});
