import { beforeEach, describe, expect, it } from 'vitest';
import { patternEditingChip } from '@/lib/chips/ay/pt3-pattern-editing';
import { OPLL_CHIP } from '@/lib/chips/opll/core';
import { OPLL_CHIP_SCHEMA, OPLL_DRUM_MODE_SETTING } from '@/lib/chips/opll/schema';
import { NoteName } from '@/lib/models/song';
import {
	planChannelLayoutChange,
	settingChangesChannels
} from '@/lib/services/project/channel-layout';
import { FileExportService } from '@/lib/services/file/project/file-export';
import { FileImportService } from '@/lib/services/file/project/file-import';
import { projectStore } from '@/lib/stores/project.svelte';
import { undoRedoStore } from '@/lib/stores/undo-redo.svelte';
import { makeOpllProject, makeOpllSong } from '../../../helpers/opll-project';

const DRUM_LABELS = ['Bass drum', 'Snare', 'Tom', 'Cymbal', 'Hi-hat'];

function plan(noteChannels: number[], drumMode = true) {
	const song = makeOpllSong(!drumMode, noteChannels);
	return planChannelLayoutChange(
		song,
		song.patterns,
		OPLL_CHIP_SCHEMA,
		OPLL_DRUM_MODE_SETTING,
		drumMode
	);
}

describe('channel layout change', () => {
	beforeEach(() => projectStore.applyProject(makeOpllProject([makeOpllSong(false, [0, 7])])));

	it('only reacts to settings that change the channels', () => {
		const song = makeOpllSong(false, []);
		const changes = (key: string, value: unknown) =>
			settingChangesChannels(OPLL_CHIP_SCHEMA, song, key, value);
		expect(changes(OPLL_DRUM_MODE_SETTING, true)).toBe(true);
		expect(changes(OPLL_DRUM_MODE_SETTING, false)).toBe(false);
		expect(changes('a4TuningHz', 432)).toBe(false);
	});

	it('keeps the shared channels and adds empty drums', () => {
		const { patterns, removedLabels, losesContent } = plan([0, 5]);
		expect(removedLabels).toEqual(['FM 7', 'FM 8', 'FM 9']);
		expect(losesContent).toBe(false);
		const { channels } = patterns[0]!;
		expect(channels.slice(6).map((channel) => channel.label)).toEqual(DRUM_LABELS);
		expect(channels[5]!.rows[0]!.note.name).toBe(NoteName.A);
		expect(channels[6]!.rows.every((row) => row.note.name === NoteName.None)).toBe(true);
	});

	it.each([
		{ from: '9 FM', channel: 6, drumMode: true },
		{ from: 'drums', channel: 10, drumMode: false }
	])('reports notes that would be lost from $from', ({ channel, drumMode }) => {
		expect(plan([channel], drumMode).losesContent).toBe(true);
	});

	it.each([
		['instrument', 1],
		['table', 1],
		['volume', 15],
		['volume', -1]
	])('reports a row that only has %s %i', (field, value) => {
		const song = makeOpllSong(false, []);
		song.patterns[0]!.channels[8]!.rows[3]![field] = value;
		const { losesContent } = planChannelLayoutChange(
			song,
			song.patterns,
			OPLL_CHIP_SCHEMA,
			OPLL_DRUM_MODE_SETTING,
			true
		);
		expect(losesContent).toBe(true);
	});

	it('keeps virtual channels with their hardware channel', () => {
		const song = makeOpllSong(false, []);
		song.virtualChannelMap = { 1: 2, 7: 3 };
		const change = planChannelLayoutChange(
			song,
			[],
			OPLL_CHIP_SCHEMA,
			OPLL_DRUM_MODE_SETTING,
			true
		);
		expect(change.virtualChannelMap).toEqual({ 1: 2 });
	});

	it('undoes and redoes as one step', () => {
		projectStore.changeChannelLayout('opll', OPLL_DRUM_MODE_SETTING, true, 'Channels');
		const labels = () => projectStore.patterns[0]![0]!.channels.map(({ label }) => label);
		const schemaLabels = () => projectStore.songs[0]!.getSchema()!.channelLabels;
		expect(labels()).toHaveLength(11);
		expect(schemaLabels()).toEqual(labels());

		undoRedoStore.undo();
		expect(labels()).toHaveLength(9);
		expect(schemaLabels()).toEqual(labels());
		expect(projectStore.patterns[0]![0]!.channels[7]!.rows[0]!.note.name).toBe(NoteName.A);

		undoRedoStore.redo();
		expect(labels()).toHaveLength(11);
		expect(schemaLabels()).toEqual(labels());
	});

	it('gives the pattern editor the channels of the song', () => {
		const labelsFor = (drumMode: boolean) =>
			patternEditingChip(OPLL_CHIP, makeOpllSong(drumMode, [])).schema.channelLabels;
		expect(labelsFor(false)).toHaveLength(9);
		expect(labelsFor(true)).toHaveLength(11);
	});

	it('loads a saved drum mode project', async () => {
		const json = FileExportService.serializeProject(
			makeOpllProject([makeOpllSong(true, [0, 10])])
		);
		const [song] = FileImportService.reconstructFromJson(json, () => OPLL_CHIP).songs;
		expect(song!.getSetting(OPLL_DRUM_MODE_SETTING)).toBe(true);
		const { channels } = song!.patterns[0]!;
		expect(channels).toHaveLength(11);
		expect(channels[10]!.label).toBe('Hi-hat');
		expect(channels[10]!.rows[0]!.note.name).toBe(NoteName.A);
	});
});
