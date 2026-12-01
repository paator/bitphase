import { describe, expect, it } from 'vitest';
import { AY_CHIP_SCHEMA } from '@/lib/chips/ay/schema';
import { Table, Project } from '@/lib/models/project';
import { Effect, EffectType, Pattern, Song } from '@/lib/models/song';
import type { PsgExportModules } from '@/lib/services/file/ay/psg-export';
import { readTaym } from '@/lib/services/file/taym/codec';
import {
	generateSharedTaymFiles,
	generateTaymFile
} from '@/lib/services/file/taym/taym-export';

async function loadModules(): Promise<PsgExportModules> {
	const samplePlayback = await import('../../../../../public/ay/ay-sample-playback.js');
	return {
		AyumiState: (await import('../../../../../public/ay/ayumi-state.js')).default,
		TrackerPatternProcessor: (
			await import('../../../../../public/tracker/tracker-pattern-processor.js')
		).default,
		AYAudioDriver: (await import('../../../../../public/ay/ay-audio-driver.js')).default,
		AYChipRegisterState: (await import('../../../../../public/ay/ay-chip-register-state.js'))
			.default,
		VirtualChannelMixer: (await import('../../../../../public/ay/virtual-channel-mixer.js'))
			.default,
		instrumentHasSample: samplePlayback.instrumentHasSample,
		advanceSamplePosition: samplePlayback.advanceSamplePosition
	};
}

function aySong(pattern: Pattern): Song {
	const song = new Song(AY_CHIP_SCHEMA);
	song.chipType = 'ay';
	song.chipFrequency = 1_773_400;
	song.interruptFrequency = 50;
	song.patterns = [pattern];
	song.tuningTable = [...(AY_CHIP_SCHEMA.defaultTuningTable ?? [])];
	return song;
}

function frameCounts(files: ArrayBuffer[]): number[] {
	return files.map((file) => readTaym(file).trak.frameCount);
}

describe('shared TAYM speed', () => {
	it('applies a speed command from the last AY chip to every TAYM', async () => {
		const modules = await loadModules();
		const changed = new Pattern(0, 2, AY_CHIP_SCHEMA);
		changed.channels[0]!.rows[0]!.effects = [new Effect(EffectType.Speed, 0, 1)];
		const songs = [0, 1, 2].map((index) =>
			aySong(index === 2 ? changed : new Pattern(0, 2, AY_CHIP_SCHEMA))
		);
		const project = new Project('shared speed', '', songs, 0, [0], [], {}, [], 3);
		const files = await generateSharedTaymFiles(project, [0, 1, 2], { modules });

		expect(frameCounts(files)).toEqual([2, 2, 2]);

		const alone = readTaym(await generateTaymFile(project, 0, { modules }));
		expect(alone.trak.frameCount).toBe(6);
	});

	it('applies a later speed change from the first chip to the other TAYMs', async () => {
		const modules = await loadModules();
		const changed = new Pattern(0, 2, AY_CHIP_SCHEMA);
		changed.channels[0]!.rows[1]!.effects = [new Effect(EffectType.Speed, 0, 5)];
		const songs = [0, 1, 2].map((index) =>
			aySong(index === 0 ? changed : new Pattern(0, 2, AY_CHIP_SCHEMA))
		);
		const project = new Project('shared speed', '', songs, 0, [0], [], {}, [], 2);
		const files = await generateSharedTaymFiles(project, [0, 1, 2], { modules });

		expect(frameCounts(files)).toEqual([7, 7, 7]);
	});

	it('steps a speed table from one chip across every TAYM', async () => {
		const modules = await loadModules();
		const changed = new Pattern(0, 3, AY_CHIP_SCHEMA);
		changed.channels[0]!.rows[0]!.effects = [new Effect(EffectType.Speed, 0, 0, 1)];
		const project = new Project(
			'shared speed',
			'',
			[aySong(new Pattern(0, 3, AY_CHIP_SCHEMA)), aySong(changed)],
			0,
			[0],
			[new Table(1, [1, 8], 0)],
			{},
			[],
			4
		);
		const files = await generateSharedTaymFiles(project, [0, 1], { modules });

		expect(frameCounts(files)).toEqual([10, 10]);

		const alone = readTaym(await generateTaymFile(project, 0, { modules }));
		expect(alone.trak.frameCount).toBe(12);
	});
});
