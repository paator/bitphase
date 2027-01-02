// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { Project } from '@/lib/models/project';
import { Effect, Instrument, Note, NoteName, Pattern } from '@/lib/models/song';
import { MixerWorkletHarness } from '../helpers/mixer-worklet-harness';
import { addSong } from '../helpers/ym2203-project';

const VIBRATO = 'V'.charCodeAt(0);
const SPEED = 3;
const NEXT_ROW = 2;
const ROWS = 8;
const VIBRATO_PARAMETER = 0x4f;

type Channel = Record<string, number>;

const PITCH_FIELDS: Record<string, string[]> = {
	ay: ['tone'],
	nes: ['period'],
	saa: ['octave', 'freq'],
	opll: ['block', 'fnum'],
	opn: ['block', 'fnum']
};

async function makeProject(chipType: string, parameters: (number | null)[]): Promise<Project> {
	const [song] = await addSong(chipType);
	const pattern = new Pattern(0, ROWS, song!.getSchema());
	parameters.forEach((parameter, index) => {
		const cell = pattern.channels[0]!.rows[index * NEXT_ROW]!;
		cell.note = new Note(NoteName.A, 4);
		cell.instrument = 1;
		if (parameter !== null) cell.effects[0] = new Effect(VIBRATO, 0, parameter);
	});
	song!.patterns = [pattern];
	const instrument = new Instrument('01', 'Lead', chipType);
	return new Project('Vibrato', '', [song!], 0, [0], [], {}, [instrument], SPEED);
}

async function playedPitches(chipType: string, parameters: (number | null)[]) {
	const harness = await MixerWorkletHarness.create(
		await makeProject(chipType, parameters),
		[1],
		false
	);
	harness.play([{ orderIndex: 0, row: 0, speed: SPEED }]);
	const pitches: number[][] = [];
	while (pitches.length < ROWS * SPEED) {
		harness.run(1);
		if (harness.played.length === pitches.length) continue;
		const { channels } = harness.played.at(-1)!.registerState as { channels: Channel[] };
		pitches.push(PITCH_FIELDS[chipType]!.map((field) => channels[0]![field]!));
	}
	return pitches;
}

describe.each(Object.keys(PITCH_FIELDS))('a note after a vibrato on %s', (chipType) => {
	const nextNote = NEXT_ROW * SPEED;

	it('plays in tune without an OFF between them', async () => {
		const plain = await playedPitches(chipType, [null, null]);
		const played = await playedPitches(chipType, [VIBRATO_PARAMETER, null]);
		expect(played.slice(0, nextNote)).not.toEqual(plain.slice(0, nextNote));
		expect(played.slice(nextNote)).toEqual(plain.slice(nextNote));
	});

	it('starts its own vibrato from the note', async () => {
		const played = await playedPitches(chipType, [VIBRATO_PARAMETER, VIBRATO_PARAMETER]);
		expect(played[nextNote]).toEqual(played[0]);
	});
});
