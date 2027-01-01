<script lang="ts">
	import { OPLL_CHIP } from './core';
	import { effectFormatSegments } from '../base/effect-reference-format';

	const SWITCH_VALUES = '0 off, 1 on';

	function operatorCommand(
		code: string,
		name: string,
		description: string,
		values: string,
		example: string
	) {
		return {
			code,
			name,
			description,
			parameter: `X: 0 both operators, 1 modulator, 2 carrier, 3 follows the instrument; Y: ${values}`,
			table: 'TX - operator and value from table X each tick',
			example: `${example}; ${code}30 instrument; ${code}T1 table`
		};
	}

	const COMMANDS = [
		{
			code: 'E1',
			name: 'Patch',
			description: "Plays a built-in patch instead of the instrument's own.",
			parameter: '01-0F built-in patch, 00 follows the instrument',
			table: 'TX - patch from table X each tick',
			example: 'E103 piano; E100 instrument; E1T1 table'
		},
		{
			code: 'E2',
			name: 'Sustain',
			description:
				"Lets notes ring after key off, instead of the instrument's Long release setting.",
			parameter: '00 off, 01 on, 02 follows the instrument',
			table: 'TX - on or off from table X each tick',
			example: 'E201 on; E202 instrument; E2T1 table'
		},
		{
			code: 'E3',
			name: 'Modulator Level',
			description:
				'Sets how bright the custom voice is. Built-in patches ignore it. The custom voice is shared, so all channels that play it change.',
			parameter: '00 the brightest, 3F the dullest, 40 and above follow the instrument',
			table: 'TX - level from table X each tick',
			example: 'E310 bright; E340 instrument; E3T1 table'
		},
		{
			code: 'E4',
			name: 'Drum Mode',
			description:
				'In a song with drum channels, switches the whole chip between drums and FM 7-9. While the drums are off, Bass drum, Snare and Tom play as FM 7, 8 and 9, and Cymbal and Hi-hat stay silent.',
			parameter: '00 FM 7-9, 01 drums',
			table: 'TX - on or off from table X each tick',
			example: 'E400 FM 7-9; E401 drums'
		},
		{
			code: 'E5',
			name: 'Feedback / Half Sine',
			description:
				'Sets how much the modulator feeds back into itself, or switches an operator to a half sine wave. The two keep separate values.',
			parameter:
				'00-07 feedback, 08 feedback follows the instrument; half sine: 1Y modulator, 2Y carrier, 4Y both, Y: 0 off, 1 on, 30 follows the instrument',
			table: 'TX - feedback or half sine from table X each tick',
			example: 'E507 harsh; E521 carrier half sine; E508 and E530 instrument; E5T1 table'
		},
		operatorCommand(
			'E6',
			'Multiplier',
			'Sets the pitch of an operator as a multiple of the note.',
			'0-F, 0 is half the note',
			'E612 modulator at twice the note'
		),
		operatorCommand(
			'E7',
			'Attack',
			'Sets the attack rate.',
			'0 never sounds, F the fastest',
			'E724 slow carrier attack'
		),
		operatorCommand(
			'E8',
			'Decay',
			'Sets the decay rate.',
			'0 stays at the peak, F the fastest',
			'E816 modulator decay 6'
		),
		operatorCommand(
			'E9',
			'Sustain Level',
			'Sets the level that the decay stops at, in steps of 3 dB.',
			'0 the loudest, F the quietest',
			'E924 carrier 12 dB down'
		),
		operatorCommand(
			'EA',
			'Release',
			'Sets the release rate.',
			'0-F, F the fastest',
			'EA23 slow carrier release'
		),
		operatorCommand(
			'EB',
			'Hold',
			'Stays at the sustain level until key off.',
			SWITCH_VALUES,
			'EB21 carrier on'
		),
		operatorCommand(
			'EC',
			'Key Rate',
			'Runs higher notes through the envelope faster.',
			SWITCH_VALUES,
			'EC01 both on'
		),
		operatorCommand(
			'ED',
			'Key Scale',
			'Makes higher notes quieter.',
			'0 none, 1 1.5 dB, 2 3 dB, 3 6 dB per octave',
			'ED12 modulator at 3 dB'
		),
		operatorCommand(
			'EE',
			'Tremolo',
			'Wobbles the level at 3.7 Hz.',
			SWITCH_VALUES,
			'EE21 carrier on'
		),
		operatorCommand(
			'EF',
			'Vibrato',
			'Wobbles the pitch at 6.4 Hz.',
			SWITCH_VALUES,
			'EF01 both on'
		)
	];
</script>

{#snippet format(value: string)}
	<code class="ml-2 font-mono">
		{#each effectFormatSegments(value) as segment, index (index)}<span
				style="color: {segment.color}">{segment.char}</span
			>{/each}
	</code>
{/snippet}

{#snippet detail(label: string, text: string)}
	<div>
		<span class="font-medium text-[var(--color-app-text-primary)]">{label}:</span>
		<span class="ml-2 text-[var(--color-app-text-secondary)]">{text}</span>
	</div>
{/snippet}

<h2
	class="mt-8 mb-3 border-b border-[var(--color-app-border)] pb-2 text-lg font-bold text-[var(--color-app-text-primary)]">
	{OPLL_CHIP.name}
</h2>
<p class="mb-4 text-[var(--color-app-text-secondary)]">
	Chip commands are entered in the channel effect column and stay until the next command of the
	same kind. The sound of a drum ignores all of them except E4. E5 to EF replace the values and
	macros of the custom voice while a note is held, and built-in patches ignore them. The chip
	holds one custom voice, and the channel that started it last sets it for all channels that play
	it.
</p>

<div class="space-y-4">
	{#each COMMANDS as command (command.code)}
		<div
			class="rounded border border-[var(--color-app-border)] bg-[var(--color-app-surface-secondary)] p-4">
			<div class="mb-2 flex items-center gap-2">
				<code
					class="rounded bg-[var(--color-app-surface)] px-2 py-1 font-mono font-bold text-[var(--color-app-text-primary)]">
					{command.code}
				</code>
				<h3 class="font-bold text-[var(--color-app-text-primary)]">{command.name}</h3>
			</div>
			<p class="mb-3 text-[var(--color-app-text-secondary)]">{command.description}</p>
			<div class="mb-2 space-y-1">
				<div>
					<span class="font-medium text-[var(--color-app-text-primary)]">Format:</span>
					{@render format(`${command.code}XY`)}
					<span class="ml-2 text-[var(--color-app-text-secondary)]">or</span>
					{@render format(`${command.code}TX`)}
				</div>
				{@render detail('Parameter', command.parameter)}
				{@render detail('Table', command.table)}
				{@render detail('Example', command.example)}
			</div>
		</div>
	{/each}
</div>
