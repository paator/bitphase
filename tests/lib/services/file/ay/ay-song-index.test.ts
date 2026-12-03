import { describe, expect, it } from 'vitest';
import { Project } from '@/lib/models/project';
import { Song } from '@/lib/models/song';
import {
	exportToPSG,
	listAySongIndices,
	resolveSingleAySongIndex
} from '@/lib/services/file/ay/psg-export';
import { exportToSNDH } from '@/lib/services/file/ay/sndh-export';

function song(chipType?: string): Song {
	const result = new Song();
	result.chipType = chipType;
	return result;
}

describe('AY song index', () => {
	it('treats a song with no chip type as AY', () => {
		const project = new Project('legacy', '', [song('nes'), song()]);

		expect(listAySongIndices(project)).toEqual([1]);
		expect(resolveSingleAySongIndex(project, 0)).toBe(1);
	});

	it('uses the sole AY song when it is not first', () => {
		const project = new Project('mixed', '', [song('nes'), song('ay')]);

		expect(resolveSingleAySongIndex(project, 0)).toBe(1);
	});

	it('keeps the requested index when several AY songs are present', () => {
		const project = new Project('multi', '', [song('ay'), song('nes'), song('ay')]);

		expect(listAySongIndices(project)).toEqual([0, 2]);
		expect(resolveSingleAySongIndex(project, 2)).toBe(2);
	});

	it('refuses PSG export when the only AY song is empty and not first', async () => {
		const ay = song('ay');
		ay.patterns = [];
		const project = new Project('mixed', '', [song('nes'), ay]);

		await expect(exportToPSG(project, 0)).rejects.toThrow('Song is empty');
	});

	it('refuses PSG export when the project has no AY song', async () => {
		const project = new Project('nes', '', [song('nes')]);

		await expect(exportToPSG(project, 0)).rejects.toThrow('Project has no AY songs to export');
	});

	it('refuses SNDH export when the resolved song is not AY', async () => {
		const project = new Project('nes', '', [song('nes'), song('saa')]);

		await expect(exportToSNDH(project, 0)).rejects.toThrow('Project has no AY songs to export');
	});
});
