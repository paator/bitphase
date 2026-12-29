import { describe, expect, it } from 'vitest';
import { AY_CHIP_SCHEMA } from '@/lib/chips/ay/schema';
import { PT3_MODE_SETTING } from '@/lib/chips/ay/song-settings';
import { getExportFormatByAction } from '@/lib/config/export-formats';
import { Project, Table } from '@/lib/models/project';
import { Effect, EffectType, Instrument, Note, NoteName, Pattern, Song } from '@/lib/models/song';
import { encodePt3 } from '@/lib/services/file/modules/pt3-export';
import { isTurboSoundPT3, splitTurboSoundPT3 } from '@/lib/services/file/modules/pt3-to-vt2';
import { makeTurboSoundProject } from '../../../../helpers/turbosound-project';
import { isPT3Buffer } from '@/lib/services/file/modules/pt3-to-vt2';
import { loadPT3File } from '@/lib/services/file/modules/vt-converter';

function makeProject(): Project {
	const song = new Song(AY_CHIP_SCHEMA);
	song.chipType = 'ay';
	song.tuningTableIndex = 2;
	song.setSetting(PT3_MODE_SETTING, true);
	const first = new Pattern(12, 4, AY_CHIP_SCHEMA);
	const second = new Pattern(42, 256, AY_CHIP_SCHEMA);
	song.patterns = [first, second];
	const row = first.channels[0].rows[0];
	row.note = new Note(NoteName.CSharp, 4);
	row.instrument = 3;
	row.table = 1;
	row.volume = 12;
	row.envelopeShape = 10;
	row.effects = [new Effect(EffectType.SlideDown, 2, 15)];
	first.patternRows[0].envelopeValue = 1200;
	first.patternRows[1].envelopeValue = 900;
	first.patternRows[0].noiseValue = 21;
	first.channels[2].rows[0].effects = [new Effect(EffectType.EnvelopeSlideUp, 3, 5)];
	first.channels[1].rows[0].effects = [new Effect(EffectType.Speed, 0, 5)];
	first.channels[2].rows[0].effects.push(new Effect(EffectType.OnOff, 0, 0x23));
	first.channels[2].effectColumnCount = 2;
	first.channels[1].rows[1].effects = [new Effect(EffectType.Speed, 0, 4)];
	first.channels[0].rows[1].effects = [new Effect(EffectType.SamplePosition, 0, 1)];
	first.channels[0].rows[3].effects = [new Effect(EffectType.OrnamentPosition, 0, 2)];
	first.channels[0].rows[2].note = new Note(NoteName.Off);
	const instrument = new Instrument('03', 'Test', 'ay');
	instrument.macros = {
		volume: { values: [15, 6], loop: 1 },
		toneAdd: { values: [0, -66], loop: 1 },
		envelopeAdd: { values: [0, -8], loop: 1 }
	};
	return new Project(
		'My tune',
		'Artist',
		[song],
		1,
		[12, 42, 12],
		[new Table(0, [0, -3, 7], 1)],
		{},
		[instrument],
		6
	);
}

describe('PT3 export', () => {
	it('is available from the export menu for one to three AY songs', () => {
		const format = getExportFormatByAction('export-pt3');
		expect(format?.isAvailable({ ay: 1 })).toBe(true);
		expect(format?.isAvailable({ ay: 2 })).toBe(true);
		expect(format?.isAvailable({ ay: 3 })).toBe(true);
		expect(format?.isAvailable({ ay: 4 })).toBe(false);
		expect(format?.isAvailable({ ay: 1, nes: 1 })).toBe(false);
	});

	it('writes a PT3 3.7 header and reimports patterns, effects, and instruments', async () => {
		const bytes = encodePt3(makeProject());
		const header = new DataView(bytes.buffer);
		expect(new TextDecoder().decode(bytes.subarray(0, 30))).toBe(
			'ProTracker 3.7 compilation of '
		);
		expect([...bytes.slice(0xc9, 0xcd)]).toEqual([0, 3, 0, 0xff]);
		expect(header.getUint16(0x67, true)).toBe(0xcd);

		const reimported = await loadPT3File({ arrayBuffer: async () => bytes.buffer } as File);
		expect(reimported.name).toBe('My tune');
		expect(reimported.author).toBe('Artist');
		expect(reimported.patternOrder).toEqual([0, 1, 0]);
		expect(reimported.loopPointId).toBe(1);
		expect(reimported.initialSpeed).toBe(6);
		expect(reimported.songs[0].patterns.map((pattern) => pattern.length)).toEqual([4, 256]);
		const [pattern] = reimported.songs[0].patterns;
		expect(pattern.patternRows.map((row) => row.noiseValue)).toEqual([21, 0, 0, 0]);
		expect(pattern.patternRows[0].envelopeValue).toBe(1200);
		expect(pattern.patternRows[1].envelopeValue).toBe(0);
		expect(pattern.patternRows[0].envelopeEffect).toBeFalsy();
		expect(pattern.channels[2].rows[0].effects).toContainEqual(
			new Effect(EffectType.EnvelopeSlideUp, 3, 5)
		);
		expect(pattern.channels[0].rows[0]).toMatchObject({
			note: new Note(NoteName.CSharp, 4),
			instrument: 3,
			table: 1,
			volume: 12,
			envelopeShape: 10,
			effects: [new Effect(EffectType.SlideDown, 2, 15)]
		});
		expect(pattern.channels[1].rows[1].effects[0]).toEqual(new Effect(EffectType.Speed, 0, 4));
		expect(pattern.channels[2].rows[0].effects).toContainEqual(
			new Effect(EffectType.OnOff, 0, 0x23)
		);
		expect(pattern.channels[0].rows[1].effects[0]).toEqual(
			new Effect(EffectType.SamplePosition, 0, 1)
		);
		expect(pattern.channels[0].rows[3].effects[0]).toEqual(
			new Effect(EffectType.OrnamentPosition, 0, 2)
		);
		expect(pattern.channels[0].rows[2].note.name).toBe(NoteName.Off);
		expect(reimported.tables[0]).toMatchObject({ rows: [0, -3, 7], loop: 1 });
		const sample = reimported.instruments.find((instrument) => instrument.id === '03');
		expect(sample?.macros?.toneAdd).toMatchObject({ values: [0, -66], loop: 1 });
		expect(sample?.macros?.envelopeAdd?.values).toEqual([0, -8]);
	});

	it.each([0, 1, 2, 3, 4])('keeps built-in tuning table %i', async (index) => {
		const project = makeProject();
		project.songs[0].tuningTableIndex = index;
		const bytes = encodePt3(project);
		expect(bytes[0x63]).toBe(index);
		const reimported = await loadPT3File({ arrayBuffer: async () => bytes.buffer } as File);
		expect(reimported.songs[0].tuningTableIndex).toBe(index);
	});

	it.each(['', 'My own header', 'PROTRACKER 3.5'])(
		'opens a module whose header text is "%s"',
		async (header) => {
			const bytes = encodePt3(makeProject());
			const expected = await loadPT3File({ arrayBuffer: async () => bytes.buffer } as File);
			const changed = bytes.slice();
			changed.fill(0, 0, 0x1e);
			changed.set(new TextEncoder().encode(header));

			expect(isPT3Buffer(changed.buffer)).toBe(true);
			const project = await loadPT3File({ arrayBuffer: async () => changed.buffer } as File);
			expect(project.patternOrder).toEqual(expected.patternOrder);
			expect(project.songs[0].patterns).toHaveLength(expected.songs[0].patterns.length);
			expect(project.name).toBe(expected.name);
		}
	);

	it('does not take other data for a module', () => {
		const bytes = encodePt3(makeProject());
		expect(isPT3Buffer(new ArrayBuffer(0))).toBe(false);
		expect(isPT3Buffer(new ArrayBuffer(4096))).toBe(false);
		expect(isPT3Buffer(new Uint8Array(4096).fill(0xff).buffer)).toBe(false);
		expect(isPT3Buffer(bytes.slice(17).buffer)).toBe(false);
	});

	it('writes a title and author with letters that PT3 cannot store', () => {
		const project = makeProject();
		project.name = 'Zażółć gęślą jaźń';
		project.author = 'Łukasz 🎵';
		const header = String.fromCharCode(...encodePt3(project).slice(0x1e, 0x62));
		expect(header.slice(0, 32).trimEnd()).toBe('Zazólc gesla jazn');
		expect(header.slice(36).trimEnd()).toBe('Lukasz ?');
		expect(project.name).toBe('Zażółć gęślą jaźń');
	});

	it('exports a TurboSound pair with independent slot banks and a shared speed', async () => {
		const project = makeProject();
		const second = new Song(AY_CHIP_SCHEMA);
		second.chipType = 'ay';
		second.setSetting(PT3_MODE_SETTING, true);
		second.patterns = project.songs[0].patterns.map(
			(pattern) => new Pattern(pattern.id, pattern.length, AY_CHIP_SCHEMA)
		);
		const row = second.patterns[0].channels[1].rows[0];
		row.note = new Note(NoteName.A, 4);
		row.instrument = 32;
		row.table = 17;
		row.effects = [new Effect(EffectType.Speed, 0, 7)];
		const secondInstrument = new Instrument('0W', 'Second chip', 'ay');
		secondInstrument.macros = { volume: { values: [9], loop: 0 } };
		project.instruments.push(secondInstrument);
		project.tables.push(new Table(16, [0, -4], 0));
		project.songs.push(second);

		const bytes = encodePt3(project);
		expect(isTurboSoundPT3(bytes.buffer)).toBe(true);
		expect(new TextDecoder().decode(bytes.slice(-4))).toBe('02TS');
		const modules = splitTurboSoundPT3(bytes.buffer);
		for (const buffer of modules) {
			const lane = await loadPT3File({ arrayBuffer: async () => buffer } as File);
			expect(lane.songs[0].patterns[0].channels[2].rows[0].effects).toContainEqual(
				new Effect(EffectType.Speed, 0, 7)
			);
		}
		const reopened = await loadPT3File({ arrayBuffer: async () => bytes.buffer } as File);
		expect(reopened.songs).toHaveLength(2);
		expect(reopened.songs[1].patterns[0].channels[1].rows[0]).toMatchObject({
			note: new Note(NoteName.A, 4),
			instrument: 1,
			table: 2
		});
		expect(row.instrument).toBe(32);
		expect(row.table).toBe(17);
		expect(
			reopened.instruments.find(({ id, songIndex }) => id === '01' && songIndex === 1)?.macros
				?.volume.values
		).toEqual([9]);
		expect(
			reopened.tables.find(({ id, songIndex }) => id === 1 && songIndex === 1)?.rows
		).toEqual([0, -4]);
	});

	it('rejects unsupported content and samples that exceed the classic PT3 length limit', () => {
		const project = makeProject();
		project.songs[0].patterns[0].channels[1].rows[2].effects = [new Effect(EffectType.Vibrato)];
		expect(() => encodePt3(project)).toThrow('unsupported channel effects');
		project.songs[0].patterns[0].channels[1].rows[2].effects = [null];
		project.instruments[0].macros = { volume: { values: Array(65).fill(15), loop: 0 } };
		expect(() => encodePt3(project)).toThrow('up to 64 steps');
	});

	it('writes silent sample steps and zero ornament steps that a position command reads past the end', async () => {
		const project = makeProject();
		const [pattern] = project.songs[0].patterns;
		pattern.channels[0].rows[1].effects = [new Effect(EffectType.SamplePosition, 0, 3)];
		pattern.channels[0].rows[3].effects = [new Effect(EffectType.OrnamentPosition, 0, 4)];
		const bytes = encodePt3(project);
		const header = new DataView(bytes.buffer);
		const sample = header.getUint16(0x69 + 3 * 2, true);
		const ornament = header.getUint16(0xa9 + 2, true);
		expect([...bytes.slice(sample, sample + 2)]).toEqual([1, 2]);
		const steps = [0, 1, 2, 3].map((step) => [
			...bytes.slice(sample + 2 + step * 4, sample + 6 + step * 4)
		]);
		expect(steps[2]).toEqual([1, 0x90, 0, 0]);
		expect(steps[3]).toEqual([1, 0x90, 0, 0]);
		expect([...bytes.slice(ornament, ornament + 7)]).toEqual([1, 3, 0, 0xfd, 7, 0, 0]);

		const reimported = await loadPT3File({ arrayBuffer: async () => bytes.buffer } as File);
		expect(reimported.tables[0].rows).toEqual([0, -3, 7]);
		expect(reimported.songs[0].patterns[0].channels[0].rows[1].effects[0]).toEqual(
			new Effect(EffectType.SamplePosition, 0, 3)
		);
	});

	it('keeps separate TurboSound orders, pattern lengths, loops, and speeds', async () => {
		const project = makeTurboSoundProject();
		const bytes = encodePt3(project);
		const reopened = await loadPT3File({ arrayBuffer: async () => bytes.buffer } as File);
		expect(reopened.songs.map((song) => song.sequence)).toEqual(
			project.songs.map((song) => song.sequence)
		);
		expect(
			reopened.songs.map((song) => song.patterns.map((pattern) => pattern.length))
		).toEqual([
			[64, 32],
			[128, 32]
		]);
	});

	it('rejects fractional envelope periods', () => {
		const project = makeProject();
		project.songs[0].patterns[0].patternRows[0].envelopeValue = 12.75;
		expect(() => encodePt3(project)).toThrow('Envelope period must be an integer');
	});

	it('exports an explicit zero envelope period as zero', async () => {
		const project = makeProject();
		project.songs[0].patterns[0].patternRows[0].envelopeValue = -1;
		const bytes = encodePt3(project);
		const reopened = await loadPT3File({ arrayBuffer: async () => bytes.buffer } as File);
		const [pattern] = reopened.songs[0].patterns;
		expect(pattern.patternRows[0].envelopeValue).toBe(0);
		expect(pattern.channels[0].rows[0].envelopeShape).toBe(10);
	});

	it('rejects an encoded module that would overflow its 16-bit pointers', () => {
		const project = makeProject();
		project.songs[0].patterns = Array.from({ length: 85 }, (_, id) => {
			const pattern = new Pattern(id, 256, AY_CHIP_SCHEMA);
			for (const { rows } of pattern.channels) {
				for (const row of rows) {
					row.note = new Note(NoteName.C, 4);
					row.instrument = 3;
				}
			}
			return pattern;
		});
		project.patternOrder = project.songs[0].patterns.map((pattern) => pattern.id);
		expect(() => encodePt3(project)).toThrow('64 KiB address limit');
	});
});
