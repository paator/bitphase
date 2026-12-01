import { describe, expect, it } from 'vitest';
import { AY_CHIP_SCHEMA } from '@/lib/chips/ay/schema';
import { Effect, EffectType, Pattern, Song } from '@/lib/models/song';
import { Project, Table } from '@/lib/models/project';
import { decodePsgFrames } from '@/lib/services/file/ay/psg-frames';
import {
	captureSongRegisterFrames,
	generateSharedPSGBuffers,
	type PsgExportModules
} from '@/lib/services/file/ay/psg-export';

async function loadModules(): Promise<PsgExportModules> {
	return {
		AyumiState: (await import('../../../../../public/ay/ayumi-state.js')).default,
		TrackerPatternProcessor: (
			await import('../../../../../public/tracker/tracker-pattern-processor.js')
		).default,
		AYAudioDriver: (await import('../../../../../public/ay/ay-audio-driver.js')).default,
		AYChipRegisterState: (await import('../../../../../public/ay/ay-chip-register-state.js'))
			.default,
		VirtualChannelMixer: (await import('../../../../../public/ay/virtual-channel-mixer.js'))
			.default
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

function projectWithSpeedOnSong(
	songWithSpeed: 0 | 1,
	initialSpeed: number,
	speed: number,
	row: number
) {
	const quiet = new Pattern(0, 2, AY_CHIP_SCHEMA);
	const changed = new Pattern(0, 2, AY_CHIP_SCHEMA);
	changed.channels[0]!.rows[row]!.effects = [new Effect(EffectType.Speed, 0, speed)];
	const songs =
		songWithSpeed === 0
			? [aySong(changed), aySong(quiet)]
			: [aySong(quiet), aySong(changed)];
	return new Project('shared speed', '', songs, 0, [0], [], {}, [], initialSpeed);
}

describe('shared PSG speed', () => {
	it('applies a speed command from one AY chip to every PSG', async () => {
		const modules = await loadModules();
		const project = projectWithSpeedOnSong(1, 3, 1, 0);
		const [first, second] = await generateSharedPSGBuffers(project, [0, 1], { modules });
		const firstFrames = decodePsgFrames(new Uint8Array(first!));
		const secondFrames = decodePsgFrames(new Uint8Array(second!));

		expect(firstFrames).toHaveLength(2);
		expect(secondFrames).toHaveLength(2);

		const alone = await captureSongRegisterFrames(project, 0, { modules });
		expect(alone.frames).toHaveLength(6);
	});

	it('applies a later speed change from the first chip to the other PSG', async () => {
		const modules = await loadModules();
		const project = projectWithSpeedOnSong(0, 2, 5, 1);
		const buffers = await generateSharedPSGBuffers(project, [0, 1], { modules });
		const lengths = buffers.map((buffer) => decodePsgFrames(new Uint8Array(buffer)).length);

		expect(lengths).toEqual([7, 7]);
	});

	it('applies a speed command on the last of three AY chips to every PSG', async () => {
		const modules = await loadModules();
		const changed = new Pattern(0, 2, AY_CHIP_SCHEMA);
		changed.channels[0]!.rows[0]!.effects = [new Effect(EffectType.Speed, 0, 1)];
		const songs = [0, 1, 2].map((index) =>
			aySong(index === 2 ? changed : new Pattern(0, 2, AY_CHIP_SCHEMA))
		);
		const project = new Project('shared speed', '', songs, 0, [0], [], {}, [], 3);
		const buffers = await generateSharedPSGBuffers(project, [0, 1, 2], { modules });
		const lengths = buffers.map((buffer) => decodePsgFrames(new Uint8Array(buffer)).length);

		expect(lengths).toEqual([2, 2, 2]);
	});

	it('steps a speed table from one chip across every PSG', async () => {
		const modules = await loadModules();
		const quiet = new Pattern(0, 3, AY_CHIP_SCHEMA);
		const changed = new Pattern(0, 3, AY_CHIP_SCHEMA);
		changed.channels[0]!.rows[0]!.effects = [new Effect(EffectType.Speed, 0, 0, 1)];
		const project = new Project(
			'shared speed',
			'',
			[aySong(quiet), aySong(changed)],
			0,
			[0],
			[new Table(1, [1, 8], 0)],
			{},
			[],
			4
		);
		const buffers = await generateSharedPSGBuffers(project, [0, 1], { modules });
		const lengths = buffers.map((buffer) => decodePsgFrames(new Uint8Array(buffer)).length);

		expect(lengths).toEqual([10, 10]);

		const alone = await captureSongRegisterFrames(project, 0, { modules });
		expect(alone.frames).toHaveLength(12);
	});
});
