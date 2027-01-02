<script lang="ts">
	import FmEffectReference from '../ymfm/FmEffectReference.svelte';
	import type { FmEffectDescription } from '../ymfm/effects';
	import { OPN_CHIP } from './core';

	const INTRO =
		'Chip commands are entered in the channel effect column and stay until the next command of the same kind. They replace the values and macros of the instrument on that channel. Every FM channel has its own voice.';

	function voiceCommand(
		code: string,
		name: string,
		description: string,
		parameter: string,
		examples: string
	): FmEffectDescription {
		return {
			code,
			name,
			description,
			parameter,
			table: 'TY - value from table Y each tick',
			example: `${examples}; ${code}T1 table`
		};
	}

	function levelCommand(code: string, operator: number): FmEffectDescription {
		return voiceCommand(
			code,
			`Operator ${operator} Level`,
			`Sets the level of operator ${operator} in steps of 0.75 dB.`,
			'00 the loudest, 7F silent, 80 and above follow the instrument',
			`${code}10 12 dB down; ${code}80 instrument`
		);
	}

	function operatorCommand(
		code: string,
		name: string,
		description: string,
		values: string,
		example: string
	): FmEffectDescription {
		return voiceCommand(
			code,
			name,
			description,
			`X: 0 all operators, 1-4 one operator, 5 follows the instrument; Y: ${values}`,
			`${example}; ${code}50 instrument`
		);
	}

	function rateCommand(
		code: string,
		name: string,
		description: string,
		example: string
	): FmEffectDescription {
		return voiceCommand(
			code,
			name,
			description,
			'00-1F all operators, 20-3F operator 1, 40-5F operator 2, 60-7F operator 3, 80-9F operator 4, A0 and above follow the instrument; 1F above each start is the fastest',
			`${example}; ${code}A0 instrument`
		);
	}

	const COMMANDS: FmEffectDescription[] = [
		voiceCommand(
			'E1',
			'Algorithm',
			'Sets how the operators are connected.',
			'00-07 algorithm, 08 and above follow the instrument',
			'E107 four carriers; E108 instrument'
		),
		voiceCommand(
			'E2',
			'Feedback',
			'Sets how much operator 1 feeds back into itself.',
			'00-07 feedback, 08 and above follow the instrument',
			'E207 harsh; E208 instrument'
		),
		levelCommand('E3', 1),
		levelCommand('E4', 2),
		levelCommand('E5', 3),
		levelCommand('E6', 4),
		operatorCommand(
			'E7',
			'Multiplier',
			'Sets the pitch of an operator as a multiple of the note.',
			'0-F, 0 is half the note',
			'E712 operator 1 at twice the note'
		),
		operatorCommand(
			'E8',
			'Operator Detune',
			'Shifts the pitch of an operator by a small amount.',
			'0-2 down, 3 in tune, 4-6 up',
			'E815 operator 1 up by 2'
		),
		rateCommand('E9', 'Attack', 'Sets the attack rate.', 'E98A slow attack on operator 4'),
		rateCommand('EA', 'Decay', 'Sets the decay rate.', 'EA0C all operators at 0C'),
		rateCommand(
			'EB',
			'Sustain Rate',
			'Sets how fast a held note fades after the decay.',
			'EB00 hold all operators'
		),
		operatorCommand(
			'EC',
			'Sustain Level',
			'Sets the level that the decay stops at, in steps of 3 dB.',
			'0 the loudest, F the quietest',
			'EC44 operator 4 12 dB down'
		),
		operatorCommand(
			'ED',
			'Release',
			'Sets the release rate.',
			'0-F, F the fastest',
			'ED43 slow release on operator 4'
		),
		operatorCommand(
			'EE',
			'Key Scale',
			'Runs higher notes through the envelope faster.',
			'0-3, 3 the strongest',
			'EE02 all operators at 2'
		),
		operatorCommand(
			'EF',
			'SSG-EG',
			'Repeats or inverts the envelope of an operator.',
			'0 off, 1 repeat down, 2 down once, 3 down and up, 4 down then loud, 5 repeat up, 6 up then loud, 7 up and down, 8 up once',
			'EF41 operator 4 repeats'
		)
	];
</script>

<FmEffectReference name={OPN_CHIP.name} intro={INTRO} commands={COMMANDS} />
