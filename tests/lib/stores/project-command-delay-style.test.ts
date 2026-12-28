import { beforeEach, describe, expect, it } from 'vitest';
import { AY_CHIP_SCHEMA } from '@/lib/chips/ay/schema';
import { NES_CHIP_SCHEMA } from '@/lib/chips/nes/schema';
import type { ChipSchema } from '@/lib/chips/base/schema';
import { CommandDelayStyle } from '@/lib/models/command-delay-style';
import { Project, Table } from '@/lib/models/project';
import { Effect, EffectType, Instrument, Pattern, Song } from '@/lib/models/song';
import { projectStore } from '@/lib/stores/project.svelte';
import { undoRedoStore } from '@/lib/stores/undo-redo.svelte';

function makeSong(schema: ChipSchema, style: CommandDelayStyle): Song {
	const song = new Song(schema);
	song.chipType = schema.chipType;
	song.commandDelayStyle = style;
	song.patterns = [new Pattern(0, 4, schema)];
	return song;
}

function openProject(...songs: Song[]): void {
	const tables = [new Table(0, [0], 0, 'Table 1')];
	const instruments = [new Instrument('01', 'Lead', 'ay')];
	projectStore.applyProject(new Project('', '', songs, 0, [0], tables, {}, instruments, 3));
}

const styles = () => projectStore.songs.map((song) => song.commandDelayStyle);

describe('commands delay style', () => {
	beforeEach(() => projectStore.applyProject(new Project()));

	it('changes every song and can be undone', () => {
		const { Bitphase, VortexTracker } = CommandDelayStyle;
		openProject(
			makeSong(AY_CHIP_SCHEMA, VortexTracker),
			makeSong(NES_CHIP_SCHEMA, VortexTracker)
		);

		projectStore.setCommandDelayStyle(Bitphase);
		expect(styles()).toEqual([Bitphase, Bitphase]);
		undoRedoStore.undo();
		expect(styles()).toEqual([VortexTracker, VortexTracker]);
		undoRedoStore.redo();
		expect(styles()).toEqual([Bitphase, Bitphase]);
	});

	it.each([
		[CommandDelayStyle.Bitphase, 1],
		[CommandDelayStyle.VortexTracker, 0]
	])('keeps the slides of a %s song when PT3 mode turns on', (style, delay) => {
		const song = makeSong(AY_CHIP_SCHEMA, style);
		song.patterns[0]!.channels[0]!.rows[0]!.effects = [new Effect(EffectType.SlideUp, 0, 4)];
		openProject(song);

		expect(projectStore.setPt3Mode(true)).toBe(true);
		expect(styles()).toEqual([CommandDelayStyle.VortexTracker]);
		expect(projectStore.patterns[0]![0]!.channels[0]!.rows[0]!.effects[0]!.delay).toBe(delay);

		projectStore.setCommandDelayStyle(CommandDelayStyle.Bitphase);
		expect(styles()).toEqual([CommandDelayStyle.VortexTracker]);

		undoRedoStore.undo();
		expect(styles()).toEqual([style]);
		expect(projectStore.patterns[0]![0]!.channels[0]!.rows[0]!.effects[0]!.delay).toBe(0);
	});
});
