import { formatPlaybackFrequencyHz, type ChipPlaybackDebugSpec } from '../base/playback-debug';
import { OPLL_REGISTER_COUNT } from '../../../../public/opll/opll-constants.js';

const VOICE_REGISTERS = [
	'Modulator flags, multiple',
	'Carrier flags, multiple',
	'Modulator scaling, level',
	'Carrier scaling, waves, feedback',
	'Modulator attack, decay',
	'Carrier attack, decay',
	'Modulator sustain, release',
	'Carrier sustain, release'
];

function registerName(register: number): string {
	if (register < VOICE_REGISTERS.length) return VOICE_REGISTERS[register]!;
	if (register === 0x0e) return 'Rhythm';
	if (register === 0x0f) return 'Test';
	const channel = (register & 0x0f) + 1;
	if (register < 0x10 || channel > 9) return 'Unused';
	if (register < 0x20) return `F-number ${channel}`;
	if (register < 0x30) return `Key, octave ${channel}`;
	return `Patch, volume ${channel}`;
}

const DEFAULT_REGISTERS = new Array<number>(OPLL_REGISTER_COUNT).fill(0);

export const OPLL_PLAYBACK_DEBUG: ChipPlaybackDebugSpec = {
	metrics: [
		{
			key: 'tone',
			label: 'Freq',
			icon: 'tone',
			accentClass: 'text-[var(--color-pattern-note)]',
			formatHz: formatPlaybackFrequencyHz
		}
	],
	registers: {
		count: OPLL_REGISTER_COUNT,
		names: DEFAULT_REGISTERS.map((_, register) => registerName(register)),
		defaultValues: DEFAULT_REGISTERS,
		normalizeRegisters: (registers) =>
			registers?.length === OPLL_REGISTER_COUNT ? registers : DEFAULT_REGISTERS
	}
};
