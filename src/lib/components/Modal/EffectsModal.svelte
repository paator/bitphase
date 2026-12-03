<script lang="ts">
	import Button from '../Button/Button.svelte';
	import { ModalPanel } from '../ModalPanel';
	import { getChipByType } from '../../chips/registry';

	const ayChipName = getChipByType('ay')?.name ?? 'AY-3-8910 / YM2149F';
	const saaChipName = getChipByType('saa')?.name ?? 'SAA1099';
	const nesChipName = getChipByType('nes')?.name ?? '2A03 / 2A07';

	let { resolve } = $props<{
		resolve?: (value?: any) => void;
	}>();

	function handleClose() {
		resolve?.();
	}

	const COLOR = {
		code: 'var(--color-pattern-effect)',
		delay: 'var(--color-pattern-envelope)',
		parameter: 'var(--color-pattern-note)',
		literal: 'var(--color-app-text-muted)',
		table: 'var(--color-pattern-table)'
	} as const;

	type Segment = { char: string; color: string };

	function getFormatSegments(value: string): Segment[] {
		if (value.length === 4 && value[2] === 'T') {
			return [
				{ char: value[0], color: COLOR.code },
				{ char: value[1], color: COLOR.delay },
				{ char: value[2], color: COLOR.literal },
				{ char: value[3], color: COLOR.parameter }
			];
		}
		if (value.length === 4) {
			return [
				{ char: value[0], color: COLOR.code },
				{ char: value[1], color: COLOR.delay },
				{ char: value[2], color: COLOR.parameter },
				{ char: value[3], color: COLOR.parameter }
			];
		}
		return [{ char: value, color: 'var(--color-app-text-secondary)' }];
	}

	const effects = [
		{
			code: 'A',
			name: 'Arpeggio',
			description: 'Rapidly alternates between the current note and two additional notes.',
			format: 'AXYZ',
			formatWithTable: 'AXTY',
			delayLabel: 'Steps length',
			delay: 'X - ticks between arpeggio steps (0-F)',
			parameter: 'Y / Z - semitone offsets (0-F). A000 (or Ax00) stops arpeggio',
			tableDescription: 'Y is table id (0-9, A-Z); offsets come from the table',
			example: 'A137 - steps length 1, offsets +3 and +7 (minor chord)'
		},
		{
			code: 'V',
			name: 'Vibrato',
			description: 'Modulates pitch up and down.',
			format: 'VXYZ',
			formatWithTable: 'VXTY',
			delay: 'X - delay between vibrato steps (0-F)',
			parameter: 'Y speed, Z depth (0-F)',
			tableDescription: 'speed/depth from table each tick',
			example: 'V158 - delay 1, speed 5, depth 8'
		},
		{
			code: '1',
			name: 'Slide Down',
			description: 'Gradually decreases pitch.',
			format: '1XYZ',
			formatWithTable: '1XTY',
			delay: 'X - delay between slide steps (0-F)',
			parameter: 'YZ - step size (00-FF)',
			tableDescription: 'step size from table each tick',
			example: '1130 - delay 1, step 30. Use . for delay 0 for a one-tick slide'
		},
		{
			code: '2',
			name: 'Slide Up',
			description: 'Gradually increases pitch. Same shape as slide down (2XYZ / 2XTY).',
			format: '2XYZ',
			formatWithTable: '2XTY',
			delay: 'X - delay between slide steps (0-F)',
			parameter: 'YZ - step size (00-FF)',
			tableDescription: 'step size from table each tick',
			example: '2150 - delay 1, step 50'
		},
		{
			code: 'P',
			name: 'Portamento',
			description:
				'Smoothly slides from the previous note to the current note (PXYZ / PXTY).',
			format: 'PXYZ',
			formatWithTable: 'PXTY',
			delay: 'X - delay between portamento steps (0-F)',
			parameter: 'YZ - portamento speed (00-FF)',
			tableDescription: 'speed from table each tick',
			example: 'P30F - delay 3, speed 0F'
		},
		{
			code: '4',
			name: 'Instrument Position',
			description: 'Sets the starting row within the instrument (4.XY).',
			format: '4.XY',
			parameter: 'XY - instrument row index to start from (00-FF)',
			example: '4.05 - start instrument from row 5'
		},
		{
			code: '5',
			name: 'Table Position',
			description: 'Sets the starting position within the table (5.XY).',
			format: '5.XY',
			parameter: 'XY - table row index to start from (00-FF)',
			example: '5.03 - start table from row 3'
		},
		{
			code: '6',
			name: 'On/Off',
			description: 'Alternates between playing and muting (6.XY / 6.TY).',
			format: '6.XY',
			formatWithTable: '6.TY',
			parameter: 'Y on duration, Z off duration (0-F)',
			tableDescription: 'on/off durations from table each tick',
			example: '6.24 - on duration 2, off duration 4'
		},
		{
			code: '7',
			name: 'Note Delay',
			description: 'Delays the note on this channel (7.XY).',
			format: '7.XY',
			parameter: 'XY - ticks to wait (01-FF)',
			example: '7.04 - wait 4 ticks'
		},
		{
			code: '8',
			name: 'Volume Slide',
			description:
				'Slides this channel volume (8XYZ / 8XTY). Y raises it, Z lowers it. 8000 stops. Continues across notes.',
			format: '8XYZ',
			formatWithTable: '8XTY',
			delay: 'X - delay between volume steps (0-F). 0 steps every tick',
			parameter: 'Y up per step, Z down per step (0-F)',
			tableDescription: 'slide value from table, using the same delay',
			example: '8203 - delay 2, down 3'
		},
		{
			code: 'D',
			name: 'Detune',
			description:
				"Offsets channel pitch by a signed amount (D.XY / D.TY). Doesn't reset on new notes. Use D.80 to bring back original tuning.",
			format: 'D.XY',
			formatWithTable: 'D.TY',
			parameter: 'XY - signed (00-FF, 80 = 0). 00-7F negative, 81-FF positive',
			tableDescription: 'detune value from table each tick',
			example: 'D.85 - detune +5'
		},
		{
			code: 'S',
			name: 'Speed',
			description: 'Changes song playback speed (S.XY / S.TY).',
			format: 'S.XY',
			formatWithTable: 'S.TY',
			parameter: 'XY - new speed value (01-FF)',
			tableDescription: 'speed from table each pattern row',
			example: 'S.03 - set speed to 3'
		},
		{
			code: 'Q',
			name: 'Song End',
			description: 'Stops the song after this row (Q...).',
			format: 'Q...',
			parameter: 'ignored',
			example: 'Q...'
		}
	];
</script>

{#snippet effectSection(title: string, first = false)}
	<h2
		class="{first
			? 'mb-3'
			: 'mt-8 mb-3'} border-b border-[var(--color-app-border)] pb-2 text-lg font-bold text-[var(--color-app-text-primary)]">
		{title}
	</h2>
{/snippet}

{#snippet effectCard(effect: (typeof effects)[number])}
	<div
		class="rounded border border-[var(--color-app-border)] bg-[var(--color-app-surface-secondary)] p-4">
		<div class="mb-2 flex items-center gap-2">
			<code
				class="rounded bg-[var(--color-app-surface)] px-2 py-1 font-mono font-bold text-[var(--color-app-text-primary)]">
				{effect.code}
			</code>
			<h3 class="font-bold text-[var(--color-app-text-primary)]">
				{effect.name}
			</h3>
		</div>
		<p class="mb-3 text-[var(--color-app-text-secondary)]">
			{effect.description}
		</p>

		<div class="mb-2 space-y-1">
			<div>
				<span class="font-medium text-[var(--color-app-text-primary)]">Format:</span>
				<code class="ml-2 font-mono"
					>{#each getFormatSegments(effect.format) as seg}
						<span style="color: {seg.color}">{seg.char}</span>{/each}</code>
			</div>

			{#if effect.delay}
				<div>
					<span class="font-medium text-[var(--color-app-text-primary)]"
						>{effect.delayLabel ?? 'Delay'}:</span>
					<span class="ml-2 text-[var(--color-app-text-secondary)]">{effect.delay}</span>
				</div>
			{/if}
			<div>
				<span class="font-medium text-[var(--color-app-text-primary)]">Parameter:</span>
				<span class="ml-2 text-[var(--color-app-text-secondary)]">{effect.parameter}</span>
			</div>
			{#if effect.formatWithTable}
				<div>
					<span class="font-medium text-[var(--color-app-text-primary)]"
						>With table:</span>
					<code class="ml-2 font-mono text-[var(--color-app-text-secondary)]"
						>{#each getFormatSegments(effect.formatWithTable) as seg}
							<span style="color: {seg.color}">{seg.char}</span>{/each}</code>
					<span class="ml-2 text-[var(--color-app-text-secondary)]"
						>- {effect.tableDescription}</span>
				</div>
			{/if}
			<div>
				<span class="font-medium text-[var(--color-app-text-primary)]">Example:</span>
				<code class="ml-2 font-mono text-[var(--color-app-text-secondary)]"
					>{effect.example}</code>
			</div>
		</div>
	</div>
{/snippet}

<ModalPanel
	title="Effects Reference"
	width="w-[700px] max-w-[90vw]"
	height="h-[90vh]"
	bodyClass="min-h-0 flex-1 overflow-x-hidden overflow-y-auto p-6">
	{#snippet children()}
		<div class="mb-4 text-[var(--color-app-text-secondary)]">
			<p class="mb-2">
				Effects are written in the effect column using the format
				<code class="rounded bg-[var(--color-app-surface-secondary)] px-1 py-0.5 font-mono">
					{#each getFormatSegments('AXYZ') as seg}
						<span style="color: {seg.color}">{seg.char}</span>
					{/each}
				</code>, where
				<code class="rounded bg-[var(--color-app-surface-secondary)] px-1 py-0.5 font-mono"
					>A</code>
				indicates the effect type and
				<code class="rounded bg-[var(--color-app-surface-secondary)] px-1 py-0.5 font-mono"
					>XYZ</code> are its parameters.
			</p>
			<p class="mb-2">
				They can also use tables as a source of parameter values:
				<code class="rounded bg-[var(--color-app-surface-secondary)] px-1 py-0.5 font-mono">
					{#each getFormatSegments('AXTY') as seg}
						<span style="color: {seg.color}">{seg.char}</span>
					{/each}
				</code>
				(<code class="font-mono">T</code> + table id). For example, rather than manually
				alternating
				<code class="font-mono">S.03</code>,
				<code class="font-mono">S.05</code>,
				<code class="font-mono">S.03</code> to create a groove tempo, you can put the tempo
				values in table 1 and simply use
				<code class="font-mono">S.T1</code>. Commands that can run together on the same row
				can each use their own table (<code class="font-mono">V1T1</code> next to
				<code class="font-mono">A0T2</code>).
			</p>
			<p>
				Effect parameters are hexadecimal (0-9, A-F). Table ids in
				<code class="font-mono">T</code> syntax use 0-9 and A-Z (for example
				<code class="font-mono">S.TZ</code>). Use
				<code class="rounded bg-[var(--color-app-surface-secondary)] px-1 py-0.5 font-mono"
					>.</code>
				for 0.
			</p>
		</div>

		{@render effectSection('General', true)}

		<div class="space-y-4">
			{#each effects as effect}
				{@render effectCard(effect)}
			{/each}
		</div>

		{@render effectSection(ayChipName)}

		<div class="mb-4 text-[var(--color-app-text-secondary)]">
			<p>
				Envelope effects use the same codes but are entered in the
				<span class="font-medium text-[var(--color-app-text-primary)]"
					>envelope effect</span> column. On top of that, there are special effects only targeted
				towards envelopes:
			</p>
		</div>

		<div
			class="rounded border border-[var(--color-app-border)] bg-[var(--color-app-surface-secondary)] p-4">
			<div class="mb-2 flex items-center gap-2">
				<code
					class="rounded bg-[var(--color-app-surface)] px-2 py-1 font-mono font-bold text-[var(--color-app-text-primary)]">
					EA
				</code>
				<h3 class="font-bold text-[var(--color-app-text-primary)]">Auto-Envelope</h3>
			</div>
			<p class="mb-3 text-[var(--color-app-text-secondary)]">
				Automatically calculates the envelope period from channel notes using a ratio. When
				active, set the envelope shape in the channel column - the envelope value is
				computed from the playing note. Enter in the envelope effect column only.
			</p>
			<div class="mb-2 space-y-1">
				<div>
					<span class="font-medium text-[var(--color-app-text-primary)]">Format:</span>
					<code class="ml-2 font-mono">
						<span style="color: {COLOR.code}">E</span><span style="color: {COLOR.delay}"
							>A</span
						><span style="color: {COLOR.parameter}">X</span><span
							style="color: {COLOR.parameter}">Y</span>
					</code>
					<span class="ml-2 text-[var(--color-app-text-secondary)]">or</span>
					<code class="ml-2 font-mono">
						<span style="color: {COLOR.code}">E</span><span style="color: {COLOR.delay}"
							>A</span
						><span style="color: {COLOR.table}">T</span><span
							style="color: {COLOR.table}">X</span>
					</code>
				</div>
				<div>
					<span class="font-medium text-[var(--color-app-text-primary)]">Parameter:</span>
					<span class="ml-2 text-[var(--color-app-text-secondary)]"
						>X numerator (1-F), Y denominator (1-F) → ratio X:Y</span>
				</div>
				<div>
					<span class="font-medium text-[var(--color-app-text-primary)]">Table:</span>
					<span class="ml-2 text-[var(--color-app-text-secondary)]"
						>TX - ratio from table X each tick. 00 turns auto-envelope off until a later
						row</span>
				</div>
				<div>
					<span class="font-medium text-[var(--color-app-text-primary)]">Example:</span>
					<code class="ml-2 font-mono text-[var(--color-app-text-secondary)]"
						>EA32 - ratio 3:2; EAT1 table</code>
				</div>
				<div>
					<span class="font-medium text-[var(--color-app-text-primary)]">Shapes:</span>
					<span class="ml-2 text-[var(--color-app-text-secondary)]"
						>Works with repeating shapes 8, A, C, E. Divisor 16 for 8/C, 32 for A/E</span>
				</div>
				<div>
					<span class="font-medium text-[var(--color-app-text-primary)]">Note:</span>
					<span class="ml-2 text-[var(--color-app-text-secondary)]"
						>Persists across rows until another envelope effect replaces it or a new
						envelope shape is written. Follows note changes in real time.</span>
				</div>
			</div>
		</div>

		<div
			class="mt-4 rounded border border-[var(--color-app-border)] bg-[var(--color-app-surface-secondary)] p-4">
			<div class="mb-2 flex items-center gap-2">
				<code
					class="rounded bg-[var(--color-app-surface)] px-2 py-1 font-mono font-bold text-[var(--color-app-text-primary)]">
					E1
				</code>
				<h3 class="font-bold text-[var(--color-app-text-primary)]">Timer PWM Min %</h3>
			</div>
			<p class="mb-3 text-[var(--color-app-text-secondary)]">
				Sets PWM sweep minimum duty for SID, syncbuzzer, or FM timer effects with exactly
				two waveform steps (for example 15 0). Hex 00-FF maps to 0-100%. While sweep is 0,
				min is unused; max sets the static pulse width. Resets on a new note or note off.
			</p>
			<div class="mb-2 space-y-1">
				<div>
					<span class="font-medium text-[var(--color-app-text-primary)]">Format:</span>
					<code class="ml-2 font-mono">
						<span style="color: {COLOR.code}">E</span><span style="color: {COLOR.delay}"
							>1</span
						><span style="color: {COLOR.parameter}">X</span><span
							style="color: {COLOR.parameter}">Y</span>
					</code>
					<span class="ml-2 text-[var(--color-app-text-secondary)]">or</span>
					<code class="ml-2 font-mono">
						<span style="color: {COLOR.code}">E</span><span style="color: {COLOR.delay}"
							>1</span
						><span style="color: {COLOR.table}">T</span><span
							style="color: {COLOR.table}">X</span>
					</code>
				</div>
				<div>
					<span class="font-medium text-[var(--color-app-text-primary)]">Parameter:</span>
					<span class="ml-2 text-[var(--color-app-text-secondary)]"
						>XY - duty percent mapped from 00-FF → 0-100</span>
				</div>
				<div>
					<span class="font-medium text-[var(--color-app-text-primary)]">Table:</span>
					<span class="ml-2 text-[var(--color-app-text-secondary)]"
						>TX - min duty from table X each tick</span>
				</div>
				<div>
					<span class="font-medium text-[var(--color-app-text-primary)]">Example:</span>
					<code class="ml-2 font-mono text-[var(--color-app-text-secondary)]"
						>E180 - about 50% min; E1T1 - table 1</code>
				</div>
			</div>
		</div>

		<div
			class="mt-4 rounded border border-[var(--color-app-border)] bg-[var(--color-app-surface-secondary)] p-4">
			<div class="mb-2 flex items-center gap-2">
				<code
					class="rounded bg-[var(--color-app-surface)] px-2 py-1 font-mono font-bold text-[var(--color-app-text-primary)]">
					E2
				</code>
				<h3 class="font-bold text-[var(--color-app-text-primary)]">Timer PWM Max %</h3>
			</div>
			<p class="mb-3 text-[var(--color-app-text-secondary)]">
				Sets PWM maximum duty (static pulse width when sweep is 0). Same eligibility and
				mapping as E1.
			</p>
			<div class="mb-2 space-y-1">
				<div>
					<span class="font-medium text-[var(--color-app-text-primary)]">Format:</span>
					<code class="ml-2 font-mono">
						<span style="color: {COLOR.code}">E</span><span style="color: {COLOR.delay}"
							>2</span
						><span style="color: {COLOR.parameter}">X</span><span
							style="color: {COLOR.parameter}">Y</span>
					</code>
					<span class="ml-2 text-[var(--color-app-text-secondary)]">or</span>
					<code class="ml-2 font-mono">
						<span style="color: {COLOR.code}">E</span><span style="color: {COLOR.delay}"
							>2</span
						><span style="color: {COLOR.table}">T</span><span
							style="color: {COLOR.table}">X</span>
					</code>
				</div>
				<div>
					<span class="font-medium text-[var(--color-app-text-primary)]">Parameter:</span>
					<span class="ml-2 text-[var(--color-app-text-secondary)]"
						>XY - duty percent mapped from 00-FF → 0-100</span>
				</div>
				<div>
					<span class="font-medium text-[var(--color-app-text-primary)]">Table:</span>
					<span class="ml-2 text-[var(--color-app-text-secondary)]"
						>TX - max duty from table X each tick</span>
				</div>
				<div>
					<span class="font-medium text-[var(--color-app-text-primary)]">Example:</span>
					<code class="ml-2 font-mono text-[var(--color-app-text-secondary)]"
						>E29E - about 62% max; E2T1 - table 1</code>
				</div>
			</div>
		</div>

		<div
			class="mt-4 rounded border border-[var(--color-app-border)] bg-[var(--color-app-surface-secondary)] p-4">
			<div class="mb-2 flex items-center gap-2">
				<code
					class="rounded bg-[var(--color-app-surface)] px-2 py-1 font-mono font-bold text-[var(--color-app-text-primary)]">
					E3
				</code>
				<h3 class="font-bold text-[var(--color-app-text-primary)]">Timer PWM Sweep</h3>
			</div>
			<p class="mb-3 text-[var(--color-app-text-secondary)]">
				Sets PWM sweep speed between min and max. Same eligibility and mapping as E1. E300
				disables sweep so max acts as static pulse width.
			</p>
			<div class="mb-2 space-y-1">
				<div>
					<span class="font-medium text-[var(--color-app-text-primary)]">Format:</span>
					<code class="ml-2 font-mono">
						<span style="color: {COLOR.code}">E</span><span style="color: {COLOR.delay}"
							>3</span
						><span style="color: {COLOR.parameter}">X</span><span
							style="color: {COLOR.parameter}">Y</span>
					</code>
					<span class="ml-2 text-[var(--color-app-text-secondary)]">or</span>
					<code class="ml-2 font-mono">
						<span style="color: {COLOR.code}">E</span><span style="color: {COLOR.delay}"
							>3</span
						><span style="color: {COLOR.table}">T</span><span
							style="color: {COLOR.table}">X</span>
					</code>
				</div>
				<div>
					<span class="font-medium text-[var(--color-app-text-primary)]">Parameter:</span>
					<span class="ml-2 text-[var(--color-app-text-secondary)]"
						>XY - sweep speed mapped from 00-FF → 0-100</span>
				</div>
				<div>
					<span class="font-medium text-[var(--color-app-text-primary)]">Table:</span>
					<span class="ml-2 text-[var(--color-app-text-secondary)]"
						>TX - sweep speed from table X each tick</span>
				</div>
				<div>
					<span class="font-medium text-[var(--color-app-text-primary)]">Example:</span>
					<code class="ml-2 font-mono text-[var(--color-app-text-secondary)]"
						>E310 - slow sweep; E3T1 - table 1</code>
				</div>
			</div>
		</div>

		<div
			class="mt-4 rounded border border-[var(--color-app-border)] bg-[var(--color-app-surface-secondary)] p-4">
			<div class="mb-2 flex items-center gap-2">
				<code
					class="rounded bg-[var(--color-app-surface)] px-2 py-1 font-mono font-bold text-[var(--color-app-text-primary)]">
					E4
				</code>
				<h3 class="font-bold text-[var(--color-app-text-primary)]">
					Timer PWM Sweep Shape
				</h3>
			</div>
			<p class="mb-3 text-[var(--color-app-text-secondary)]">
				Selects the PWM sweep automation curve (triangle, sine, saw up, saw down, square).
				Same eligibility as E1.
			</p>
			<div class="mb-2 space-y-1">
				<div>
					<span class="font-medium text-[var(--color-app-text-primary)]">Format:</span>
					<code class="ml-2 font-mono">
						<span style="color: {COLOR.code}">E</span><span style="color: {COLOR.delay}"
							>4</span
						><span style="color: {COLOR.parameter}">X</span><span
							style="color: {COLOR.parameter}">Y</span>
					</code>
					<span class="ml-2 text-[var(--color-app-text-secondary)]">or</span>
					<code class="ml-2 font-mono">
						<span style="color: {COLOR.code}">E</span><span style="color: {COLOR.delay}"
							>4</span
						><span style="color: {COLOR.table}">T</span><span
							style="color: {COLOR.table}">X</span>
					</code>
				</div>
				<div>
					<span class="font-medium text-[var(--color-app-text-primary)]">Parameter:</span>
					<span class="ml-2 text-[var(--color-app-text-secondary)]"
						>XY - 00 triangle, 01 sine, 02 saw up, 03 saw down, 04 square (wraps)</span>
				</div>
				<div>
					<span class="font-medium text-[var(--color-app-text-primary)]">Table:</span>
					<span class="ml-2 text-[var(--color-app-text-secondary)]"
						>TX - shape index from table X each tick</span>
				</div>
				<div>
					<span class="font-medium text-[var(--color-app-text-primary)]">Example:</span>
					<code class="ml-2 font-mono text-[var(--color-app-text-secondary)]"
						>E401 - sine; E4T1 - table 1</code>
				</div>
			</div>
		</div>

		<div
			class="mt-4 rounded border border-[var(--color-app-border)] bg-[var(--color-app-surface-secondary)] p-4">
			<div class="mb-2 flex items-center gap-2">
				<code
					class="rounded bg-[var(--color-app-surface)] px-2 py-1 font-mono font-bold text-[var(--color-app-text-primary)]">
					E5
				</code>
				<h3 class="font-bold text-[var(--color-app-text-primary)]">
					Timer PWM Sweep Start
				</h3>
			</div>
			<p class="mb-3 text-[var(--color-app-text-secondary)]">
				Sets the start position on the PWM sweep automation curve (0-1000, shown as 0%-100%
				in the editor). Hex 00-FF maps onto that range. Also jumps the live sweep to that
				position. Same eligibility as E1.
			</p>
			<div class="mb-2 space-y-1">
				<div>
					<span class="font-medium text-[var(--color-app-text-primary)]">Format:</span>
					<code class="ml-2 font-mono">
						<span style="color: {COLOR.code}">E</span><span style="color: {COLOR.delay}"
							>5</span
						><span style="color: {COLOR.parameter}">X</span><span
							style="color: {COLOR.parameter}">Y</span>
					</code>
					<span class="ml-2 text-[var(--color-app-text-secondary)]">or</span>
					<code class="ml-2 font-mono">
						<span style="color: {COLOR.code}">E</span><span style="color: {COLOR.delay}"
							>5</span
						><span style="color: {COLOR.table}">T</span><span
							style="color: {COLOR.table}">X</span>
					</code>
				</div>
				<div>
					<span class="font-medium text-[var(--color-app-text-primary)]">Parameter:</span>
					<span class="ml-2 text-[var(--color-app-text-secondary)]"
						>XY - start phase mapped from 00-FF → 0-1000</span>
				</div>
				<div>
					<span class="font-medium text-[var(--color-app-text-primary)]">Table:</span>
					<span class="ml-2 text-[var(--color-app-text-secondary)]"
						>TX - start phase from table X each tick (also jumps the live sweep)</span>
				</div>
				<div>
					<span class="font-medium text-[var(--color-app-text-primary)]">Example:</span>
					<code class="ml-2 font-mono text-[var(--color-app-text-secondary)]"
						>E580 - about halfway (50%); E5T1 - table 1</code>
				</div>
			</div>
		</div>

		<div
			class="mt-4 rounded border border-[var(--color-app-border)] bg-[var(--color-app-surface-secondary)] p-4">
			<div class="mb-2 flex items-center gap-2">
				<code
					class="rounded bg-[var(--color-app-surface)] px-2 py-1 font-mono font-bold text-[var(--color-app-text-primary)]">
					E6
				</code>
				<h3 class="font-bold text-[var(--color-app-text-primary)]">Waveform</h3>
			</div>
			<p class="mb-3 text-[var(--color-app-text-secondary)]">
				Forces this channel's tone, noise, and envelope outputs. Stays until the next E6. 08
				and above follow the instrument again.
			</p>
			<div class="mb-2 space-y-1">
				<div>
					<span class="font-medium text-[var(--color-app-text-primary)]">Format:</span>
					<code class="ml-2 font-mono">
						<span style="color: {COLOR.code}">E</span><span style="color: {COLOR.delay}"
							>6</span
						><span style="color: {COLOR.parameter}">X</span><span
							style="color: {COLOR.parameter}">Y</span>
					</code>
					<span class="ml-2 text-[var(--color-app-text-secondary)]">or</span>
					<code class="ml-2 font-mono">
						<span style="color: {COLOR.code}">E</span><span style="color: {COLOR.delay}"
							>6</span
						><span style="color: {COLOR.table}">T</span><span
							style="color: {COLOR.table}">X</span>
					</code>
				</div>
				<div>
					<span class="font-medium text-[var(--color-app-text-primary)]">Parameter:</span>
					<span class="ml-2 text-[var(--color-app-text-secondary)]"
						>XY bits: 1 tone, 2 noise, 4 envelope. Combine them. 08 follows the
						instrument</span>
				</div>
				<div>
					<span class="font-medium text-[var(--color-app-text-primary)]">Table:</span>
					<span class="ml-2 text-[var(--color-app-text-secondary)]"
						>TX - mixer bits from table X each tick</span>
				</div>
				<div>
					<span class="font-medium text-[var(--color-app-text-primary)]">Example:</span>
					<code class="ml-2 font-mono text-[var(--color-app-text-secondary)]"
						>E601 tone; E603 tone and noise; E607 all three; E608 instrument; E6T1 table</code>
				</div>
			</div>
		</div>

		{@render effectSection(saaChipName)}

		<div class="mb-4 text-[var(--color-app-text-secondary)]">
			<p>
				Chip commands are entered in the channel effect column. E1, E2, and E6 stay until
				the next command of the same kind. EA stays until a newer EA in the same channel
				group.
			</p>
		</div>

		<div class="space-y-4">
			<div
				class="rounded border border-[var(--color-app-border)] bg-[var(--color-app-surface-secondary)] p-4">
				<div class="mb-2 flex items-center gap-2">
					<code
						class="rounded bg-[var(--color-app-surface)] px-2 py-1 font-mono font-bold text-[var(--color-app-text-primary)]">
						E1
					</code>
					<h3 class="font-bold text-[var(--color-app-text-primary)]">Stereo Invert</h3>
				</div>
				<p class="mb-3 text-[var(--color-app-text-secondary)]">
					Swaps this channel's left and right levels.
				</p>
				<div class="mb-2 space-y-1">
					<div>
						<span class="font-medium text-[var(--color-app-text-primary)]"
							>Format:</span>
						<code class="ml-2 font-mono">
							<span style="color: {COLOR.code}">E</span><span
								style="color: {COLOR.delay}">1</span
							><span style="color: {COLOR.parameter}">X</span><span
								style="color: {COLOR.parameter}">Y</span>
						</code>
					</div>
					<div>
						<span class="font-medium text-[var(--color-app-text-primary)]"
							>Parameter:</span>
						<span class="ml-2 text-[var(--color-app-text-secondary)]"
							>00 off, 01 on</span>
					</div>
					<div>
						<span class="font-medium text-[var(--color-app-text-primary)]"
							>Example:</span>
						<code class="ml-2 font-mono text-[var(--color-app-text-secondary)]"
							>E101</code>
					</div>
				</div>
			</div>

			<div
				class="rounded border border-[var(--color-app-border)] bg-[var(--color-app-surface-secondary)] p-4">
				<div class="mb-2 flex items-center gap-2">
					<code
						class="rounded bg-[var(--color-app-surface)] px-2 py-1 font-mono font-bold text-[var(--color-app-text-primary)]">
						E2
					</code>
					<h3 class="font-bold text-[var(--color-app-text-primary)]">Noise Lock</h3>
				</div>
				<p class="mb-3 text-[var(--color-app-text-secondary)]">
					Locks the noise clock of this channel's group to the same setting as noise
					column 3. A command on A, B, or C locks the first group. A command on D, E, or F
					locks the second.
				</p>
				<div class="mb-2 space-y-1">
					<div>
						<span class="font-medium text-[var(--color-app-text-primary)]"
							>Format:</span>
						<code class="ml-2 font-mono">
							<span style="color: {COLOR.code}">E</span><span
								style="color: {COLOR.delay}">2</span
							><span style="color: {COLOR.parameter}">X</span><span
								style="color: {COLOR.parameter}">Y</span>
						</code>
					</div>
					<div>
						<span class="font-medium text-[var(--color-app-text-primary)]"
							>Parameter:</span>
						<span class="ml-2 text-[var(--color-app-text-secondary)]"
							>00 off, 01 lock</span>
					</div>
					<div>
						<span class="font-medium text-[var(--color-app-text-primary)]"
							>Example:</span>
						<code class="ml-2 font-mono text-[var(--color-app-text-secondary)]"
							>E201</code>
					</div>
				</div>
			</div>

			<div
				class="rounded border border-[var(--color-app-border)] bg-[var(--color-app-surface-secondary)] p-4">
				<div class="mb-2 flex items-center gap-2">
					<code
						class="rounded bg-[var(--color-app-surface)] px-2 py-1 font-mono font-bold text-[var(--color-app-text-primary)]">
						E6
					</code>
					<h3 class="font-bold text-[var(--color-app-text-primary)]">Waveform</h3>
				</div>
				<p class="mb-3 text-[var(--color-app-text-secondary)]">
					Forces this channel's tone and noise instead of the instrument. 04 and above
					follow the instrument again.
				</p>
				<div class="mb-2 space-y-1">
					<div>
						<span class="font-medium text-[var(--color-app-text-primary)]"
							>Format:</span>
						<code class="ml-2 font-mono">
							<span style="color: {COLOR.code}">E</span><span
								style="color: {COLOR.delay}">6</span
							><span style="color: {COLOR.parameter}">X</span><span
								style="color: {COLOR.parameter}">Y</span>
						</code>
						<span class="ml-2 text-[var(--color-app-text-secondary)]">or</span>
						<code class="ml-2 font-mono">
							<span style="color: {COLOR.code}">E</span><span
								style="color: {COLOR.delay}">6</span
							><span style="color: {COLOR.table}">T</span><span
								style="color: {COLOR.table}">X</span>
						</code>
					</div>
					<div>
						<span class="font-medium text-[var(--color-app-text-primary)]"
							>Parameter:</span>
						<span class="ml-2 text-[var(--color-app-text-secondary)]"
							>XY bits: 1 tone, 2 noise. Combine them. 04 follows the instrument</span>
					</div>
					<div>
						<span class="font-medium text-[var(--color-app-text-primary)]">Table:</span>
						<span class="ml-2 text-[var(--color-app-text-secondary)]"
							>TX - mixer bits from table X each tick</span>
					</div>
					<div>
						<span class="font-medium text-[var(--color-app-text-primary)]"
							>Example:</span>
						<code class="ml-2 font-mono text-[var(--color-app-text-secondary)]"
							>E601 tone; E602 noise; E603 both; E604 instrument; E6T1 table</code>
					</div>
				</div>
			</div>

			<div
				class="rounded border border-[var(--color-app-border)] bg-[var(--color-app-surface-secondary)] p-4">
				<div class="mb-2 flex items-center gap-2">
					<code
						class="rounded bg-[var(--color-app-surface)] px-2 py-1 font-mono font-bold text-[var(--color-app-text-primary)]">
						EA
					</code>
					<h3 class="font-bold text-[var(--color-app-text-primary)]">Auto-Envelope</h3>
				</div>
				<p class="mb-3 text-[var(--color-app-text-secondary)]">
					Uses this channel's note as the envelope clock for its group. A-C clock channel
					B. D-F clock channel E. Both halves of the ratio must be 1-F. A zero half turns
					auto-envelope off for that group. The clock channel is rewritten to source
					period × X / Y, and its tone and noise are silenced while a clocked envelope
					shape is running.
				</p>
				<div class="mb-2 space-y-1">
					<div>
						<span class="font-medium text-[var(--color-app-text-primary)]"
							>Format:</span>
						<code class="ml-2 font-mono">
							<span style="color: {COLOR.code}">E</span><span
								style="color: {COLOR.delay}">A</span
							><span style="color: {COLOR.parameter}">X</span><span
								style="color: {COLOR.parameter}">Y</span>
						</code>
						<span class="ml-2 text-[var(--color-app-text-secondary)]">or</span>
						<code class="ml-2 font-mono">
							<span style="color: {COLOR.code}">E</span><span
								style="color: {COLOR.delay}">A</span
							><span style="color: {COLOR.table}">T</span><span
								style="color: {COLOR.table}">X</span>
						</code>
					</div>
					<div>
						<span class="font-medium text-[var(--color-app-text-primary)]"
							>Parameter:</span>
						<span class="ml-2 text-[var(--color-app-text-secondary)]"
							>X numerator (1-F), Y denominator (1-F)</span>
					</div>
					<div>
						<span class="font-medium text-[var(--color-app-text-primary)]">Table:</span>
						<span class="ml-2 text-[var(--color-app-text-secondary)]"
							>TX - ratio from table X each tick. 00 in the table turns the group off</span>
					</div>
					<div>
						<span class="font-medium text-[var(--color-app-text-primary)]"
							>Example:</span>
						<code class="ml-2 font-mono text-[var(--color-app-text-secondary)]"
							>EA32 - ratio 3:2; EA00 off; EAT1 table</code>
					</div>
				</div>
			</div>
		</div>

		{@render effectSection(nesChipName)}

		<div class="space-y-4">
			<div
				class="rounded border border-[var(--color-app-border)] bg-[var(--color-app-surface-secondary)] p-4">
				<div class="mb-2 flex items-center gap-2">
					<code
						class="rounded bg-[var(--color-app-surface)] px-2 py-1 font-mono font-bold text-[var(--color-app-text-primary)]">
						E1
					</code>
					<h3 class="font-bold text-[var(--color-app-text-primary)]">Pulse Width</h3>
				</div>
				<p class="mb-3 text-[var(--color-app-text-secondary)]">
					Sets or automates square pulse width on Pulse 1 and Pulse 2. Persists through
					note off until a new E1. Use E100 to restore the instrument duty cycle.
				</p>
				<div class="mb-2 space-y-1">
					<div>
						<span class="font-medium text-[var(--color-app-text-primary)]"
							>Format:</span>
						<code class="ml-2 font-mono">
							<span style="color: {COLOR.code}">E</span><span
								style="color: {COLOR.delay}">1</span
							><span style="color: {COLOR.parameter}">X</span><span
								style="color: {COLOR.parameter}">Y</span>
						</code>
						<span class="ml-2 text-[var(--color-app-text-secondary)]">or</span>
						<code class="ml-2 font-mono">
							<span style="color: {COLOR.code}">E</span><span
								style="color: {COLOR.delay}">1</span
							><span style="color: {COLOR.table}">T</span><span
								style="color: {COLOR.table}">X</span>
						</code>
					</div>
					<div>
						<span class="font-medium text-[var(--color-app-text-primary)]"
							>Parameter:</span>
						<span class="ml-2 text-[var(--color-app-text-secondary)]"
							>00 restores instrument duty; 01-04 select duty cycles 1-4 (12.5%, 25%,
							50%, 75%)</span>
					</div>
					<div>
						<span class="font-medium text-[var(--color-app-text-primary)]">Table:</span>
						<span class="ml-2 text-[var(--color-app-text-secondary)]"
							>TX - values from table X each tick (0 = instrument duty)</span>
					</div>
					<div>
						<span class="font-medium text-[var(--color-app-text-primary)]"
							>Examples:</span>
						<code class="ml-2 font-mono text-[var(--color-app-text-secondary)]"
							>E100</code
						>,
						<code class="ml-2 font-mono text-[var(--color-app-text-secondary)]"
							>E102</code
						>,
						<code class="ml-2 font-mono text-[var(--color-app-text-secondary)]"
							>E1T1</code>
					</div>
				</div>
			</div>

			<div
				class="rounded border border-[var(--color-app-border)] bg-[var(--color-app-surface-secondary)] p-4">
				<div class="mb-2 flex items-center gap-2">
					<code
						class="rounded bg-[var(--color-app-surface)] px-2 py-1 font-mono font-bold text-[var(--color-app-text-primary)]">
						E2
					</code>
					<h3 class="font-bold text-[var(--color-app-text-primary)]">Sweep Up</h3>
				</div>
				<p class="mb-3 text-[var(--color-app-text-secondary)]">
					Hardware pitch sweep up on Pulse 1 / Pulse 2 (E2XY / E2TX). A new note clears
					the sweep unless that note has E2 or E3.
				</p>
				<div class="mb-2 space-y-1">
					<div>
						<span class="font-medium text-[var(--color-app-text-primary)]"
							>Format:</span>
						<code class="ml-2 font-mono">
							<span style="color: {COLOR.code}">E</span><span
								style="color: {COLOR.delay}">2</span
							><span style="color: {COLOR.parameter}">X</span><span
								style="color: {COLOR.parameter}">Y</span>
						</code>
						<span class="ml-2 text-[var(--color-app-text-secondary)]">or</span>
						<code class="ml-2 font-mono">
							<span style="color: {COLOR.code}">E</span><span
								style="color: {COLOR.delay}">2</span
							><span style="color: {COLOR.table}">T</span><span
								style="color: {COLOR.table}">X</span>
						</code>
					</div>
					<div>
						<span class="font-medium text-[var(--color-app-text-primary)]"
							>Parameter:</span>
						<span class="ml-2 text-[var(--color-app-text-secondary)]"
							>X = sweep time (0-7), Y = shift (0-7). Y = 0 disables.</span>
					</div>
					<div>
						<span class="font-medium text-[var(--color-app-text-primary)]"
							>Examples:</span>
						<code class="ml-2 font-mono text-[var(--color-app-text-secondary)]"
							>E247</code
						>,
						<code class="ml-2 font-mono text-[var(--color-app-text-secondary)]"
							>E2T1</code
						>,
						<code class="ml-2 font-mono text-[var(--color-app-text-secondary)]"
							>E200</code>
					</div>
				</div>
			</div>

			<div
				class="rounded border border-[var(--color-app-border)] bg-[var(--color-app-surface-secondary)] p-4">
				<div class="mb-2 flex items-center gap-2">
					<code
						class="rounded bg-[var(--color-app-surface)] px-2 py-1 font-mono font-bold text-[var(--color-app-text-primary)]">
						E3
					</code>
					<h3 class="font-bold text-[var(--color-app-text-primary)]">Sweep Down</h3>
				</div>
				<p class="mb-3 text-[var(--color-app-text-secondary)]">
					Same format as E2, sweeping down (E3XY / E3TX). A new note clears it the same
					way.
				</p>
				<div class="mb-2 space-y-1">
					<div>
						<span class="font-medium text-[var(--color-app-text-primary)]"
							>Format:</span>
						<code class="ml-2 font-mono">
							<span style="color: {COLOR.code}">E</span><span
								style="color: {COLOR.delay}">3</span
							><span style="color: {COLOR.parameter}">X</span><span
								style="color: {COLOR.parameter}">Y</span>
						</code>
						<span class="ml-2 text-[var(--color-app-text-secondary)]">or</span>
						<code class="ml-2 font-mono">
							<span style="color: {COLOR.code}">E</span><span
								style="color: {COLOR.delay}">3</span
							><span style="color: {COLOR.table}">T</span><span
								style="color: {COLOR.table}">X</span>
						</code>
					</div>
					<div>
						<span class="font-medium text-[var(--color-app-text-primary)]"
							>Examples:</span>
						<code class="ml-2 font-mono text-[var(--color-app-text-secondary)]"
							>E317</code
						>,
						<code class="ml-2 font-mono text-[var(--color-app-text-secondary)]"
							>E3T1</code
						>,
						<code class="ml-2 font-mono text-[var(--color-app-text-secondary)]"
							>E300</code>
					</div>
				</div>
			</div>

			<div
				class="rounded border border-[var(--color-app-border)] bg-[var(--color-app-surface-secondary)] p-4">
				<div class="mb-2 flex items-center gap-2">
					<code
						class="rounded bg-[var(--color-app-surface)] px-2 py-1 font-mono font-bold text-[var(--color-app-text-primary)]">
						E4
					</code>
					<h3 class="font-bold text-[var(--color-app-text-primary)]">Delta Counter</h3>
				</div>
				<p class="mb-3 text-[var(--color-app-text-secondary)]">
					Writes the DPCM delta counter on the DPCM channel. Higher values attenuate
					triangle, noise, and DPCM. The level stays through a new note until the next E4.
					A DPCM note cut writes it back to 00. It does not restart a playing sample.
				</p>
				<div class="mb-2 space-y-1">
					<div>
						<span class="font-medium text-[var(--color-app-text-primary)]"
							>Format:</span>
						<code class="ml-2 font-mono">
							<span style="color: {COLOR.code}">E</span><span
								style="color: {COLOR.delay}">4</span
							><span style="color: {COLOR.parameter}">X</span><span
								style="color: {COLOR.parameter}">Y</span>
						</code>
						<span class="ml-2 text-[var(--color-app-text-secondary)]">or</span>
						<code class="ml-2 font-mono">
							<span style="color: {COLOR.code}">E</span><span
								style="color: {COLOR.delay}">4</span
							><span style="color: {COLOR.table}">T</span><span
								style="color: {COLOR.table}">X</span>
						</code>
					</div>
					<div>
						<span class="font-medium text-[var(--color-app-text-primary)]"
							>Parameter:</span>
						<span class="ml-2 text-[var(--color-app-text-secondary)]">XY - 00-7F</span>
					</div>
					<div>
						<span class="font-medium text-[var(--color-app-text-primary)]">Table:</span>
						<span class="ml-2 text-[var(--color-app-text-secondary)]"
							>TX - level from table X each tick</span>
					</div>
					<div>
						<span class="font-medium text-[var(--color-app-text-primary)]"
							>Examples:</span>
						<code class="ml-2 font-mono text-[var(--color-app-text-secondary)]"
							>E400</code
						>,
						<code class="ml-2 font-mono text-[var(--color-app-text-secondary)]"
							>E47F</code
						>,
						<code class="ml-2 font-mono text-[var(--color-app-text-secondary)]"
							>E4T1</code>
					</div>
				</div>
			</div>

			<div
				class="rounded border border-[var(--color-app-border)] bg-[var(--color-app-surface-secondary)] p-4">
				<div class="mb-2 flex items-center gap-2">
					<code
						class="rounded bg-[var(--color-app-surface)] px-2 py-1 font-mono font-bold text-[var(--color-app-text-primary)]">
						E5
					</code>
					<h3 class="font-bold text-[var(--color-app-text-primary)]">Length Counter</h3>
				</div>
				<p class="mb-3 text-[var(--color-app-text-secondary)]">
					Loads the hardware length counter on pulse, triangle, and noise. The note goes
					silent when the counter expires, and a new note reloads the same length. The
					index stays until the next E5.
				</p>
				<div class="mb-2 space-y-1">
					<div>
						<span class="font-medium text-[var(--color-app-text-primary)]"
							>Format:</span>
						<code class="ml-2 font-mono">
							<span style="color: {COLOR.code}">E</span><span
								style="color: {COLOR.delay}">5</span
							><span style="color: {COLOR.parameter}">X</span><span
								style="color: {COLOR.parameter}">Y</span>
						</code>
					</div>
					<div>
						<span class="font-medium text-[var(--color-app-text-primary)]"
							>Parameter:</span>
						<span class="ml-2 text-[var(--color-app-text-secondary)]">XY - 00-1F</span>
					</div>
					<div>
						<span class="font-medium text-[var(--color-app-text-primary)]"
							>Examples:</span>
						<code class="ml-2 font-mono text-[var(--color-app-text-secondary)]"
							>E501</code
						>,
						<code class="ml-2 font-mono text-[var(--color-app-text-secondary)]"
							>E503</code
						>,
						<code class="ml-2 font-mono text-[var(--color-app-text-secondary)]"
							>E51F</code>
					</div>
				</div>
			</div>

			<div
				class="rounded border border-[var(--color-app-border)] bg-[var(--color-app-surface-secondary)] p-4">
				<div class="mb-2 flex items-center gap-2">
					<code
						class="rounded bg-[var(--color-app-surface)] px-2 py-1 font-mono font-bold text-[var(--color-app-text-primary)]">
						E6
					</code>
					<h3 class="font-bold text-[var(--color-app-text-primary)]">Envelope Mode</h3>
				</div>
				<p class="mb-3 text-[var(--color-app-text-secondary)]">
					Sets the pulse and noise envelope mode. 00 is hardware decay with the length
					counter, 01 is constant volume with the length counter, 02 is a looping decay,
					and 03 is constant volume. The mode stays until the next E6.
				</p>
				<div class="mb-2 space-y-1">
					<div>
						<span class="font-medium text-[var(--color-app-text-primary)]"
							>Format:</span>
						<code class="ml-2 font-mono">
							<span style="color: {COLOR.code}">E</span><span
								style="color: {COLOR.delay}">6</span
							><span style="color: {COLOR.parameter}">X</span><span
								style="color: {COLOR.parameter}">Y</span>
						</code>
					</div>
					<div>
						<span class="font-medium text-[var(--color-app-text-primary)]"
							>Parameter:</span>
						<span class="ml-2 text-[var(--color-app-text-secondary)]">XY - 00-03</span>
					</div>
					<div>
						<span class="font-medium text-[var(--color-app-text-primary)]"
							>Examples:</span>
						<code class="ml-2 font-mono text-[var(--color-app-text-secondary)]"
							>E600</code
						>,
						<code class="ml-2 font-mono text-[var(--color-app-text-secondary)]"
							>E602</code
						>,
						<code class="ml-2 font-mono text-[var(--color-app-text-secondary)]"
							>E603</code>
					</div>
				</div>
			</div>

			<div
				class="rounded border border-[var(--color-app-border)] bg-[var(--color-app-surface-secondary)] p-4">
				<div class="mb-2 flex items-center gap-2">
					<code
						class="rounded bg-[var(--color-app-surface)] px-2 py-1 font-mono font-bold text-[var(--color-app-text-primary)]">
						E7
					</code>
					<h3 class="font-bold text-[var(--color-app-text-primary)]">DPCM Frequency</h3>
				</div>
				<p class="mb-3 text-[var(--color-app-text-secondary)]">
					Sets the DPCM sample rate. On a note it replaces the instrument pitch. On a
					later row it changes the rate of the sample already playing. The next note uses
					the instrument pitch again.
				</p>
				<div class="mb-2 space-y-1">
					<div>
						<span class="font-medium text-[var(--color-app-text-primary)]"
							>Format:</span>
						<code class="ml-2 font-mono">
							<span style="color: {COLOR.code}">E</span><span
								style="color: {COLOR.delay}">7</span
							><span style="color: {COLOR.parameter}">X</span><span
								style="color: {COLOR.parameter}">Y</span>
						</code>
					</div>
					<div>
						<span class="font-medium text-[var(--color-app-text-primary)]"
							>Parameter:</span>
						<span class="ml-2 text-[var(--color-app-text-secondary)]">XY - 00-0F</span>
					</div>
					<div>
						<span class="font-medium text-[var(--color-app-text-primary)]"
							>Examples:</span>
						<code class="ml-2 font-mono text-[var(--color-app-text-secondary)]"
							>E700</code
						>,
						<code class="ml-2 font-mono text-[var(--color-app-text-secondary)]"
							>E70F</code>
					</div>
				</div>
			</div>

			<div
				class="rounded border border-[var(--color-app-border)] bg-[var(--color-app-surface-secondary)] p-4">
				<div class="mb-2 flex items-center gap-2">
					<code
						class="rounded bg-[var(--color-app-surface)] px-2 py-1 font-mono font-bold text-[var(--color-app-text-primary)]">
						E8
					</code>
					<h3 class="font-bold text-[var(--color-app-text-primary)]">Linear Counter</h3>
				</div>
				<p class="mb-3 text-[var(--color-app-text-secondary)]">
					Writes the triangle linear counter. 00-7F loads the counter and lets it run.
					80-FF halts it, and the low 7 bits stay the reload value. The value stays until
					the next E8.
				</p>
				<div class="mb-2 space-y-1">
					<div>
						<span class="font-medium text-[var(--color-app-text-primary)]"
							>Format:</span>
						<code class="ml-2 font-mono">
							<span style="color: {COLOR.code}">E</span><span
								style="color: {COLOR.delay}">8</span
							><span style="color: {COLOR.parameter}">X</span><span
								style="color: {COLOR.parameter}">Y</span>
						</code>
					</div>
					<div>
						<span class="font-medium text-[var(--color-app-text-primary)]"
							>Parameter:</span>
						<span class="ml-2 text-[var(--color-app-text-secondary)]">XY - 00-FF</span>
					</div>
					<div>
						<span class="font-medium text-[var(--color-app-text-primary)]"
							>Examples:</span>
						<code class="ml-2 font-mono text-[var(--color-app-text-secondary)]"
							>E840</code
						>,
						<code class="ml-2 font-mono text-[var(--color-app-text-secondary)]"
							>E8FF</code>
					</div>
				</div>
			</div>
		</div>
	{/snippet}

	{#snippet footer()}
		<Button variant="primary" onclick={handleClose}>Close</Button>
	{/snippet}
</ModalPanel>
