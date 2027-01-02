<script lang="ts">
	import Button from '../Button/Button.svelte';
	import { ModalPanel } from '../ModalPanel';
	import { getAllChips } from '../../chips/registry';
	import { effectFormatSegments } from '../../chips/base/effect-reference-format';

	let { resolve } = $props<{
		resolve?: (value?: undefined) => void;
	}>();

	const chipReferences = Promise.all(
		getAllChips().map((chip) => chip.loadEffectReference?.() ?? Promise.resolve(null))
	).then((loaded) => loaded.flatMap((module) => (module ? [module.default] : [])));

	function handleClose() {
		resolve?.();
	}

	function getFormatSegments(value: string) {
		return effectFormatSegments(value);
	}

	const effects = [
		{
			code: 'A',
			name: 'Arpeggio',
			description: 'Rapidly alternates between the current note and two additional notes.',
			format: 'AXYZ',
			formatWithTable: 'AXTY',
			stepLength: 'X - ticks per arpeggio step (0-F)',
			parameter: 'Y / Z - semitone offsets (0-F). A000 (or Ax00) stops arpeggio',
			tableDescription: 'Y is table id (0-9, A-Z); offsets come from the table',
			example: 'A137 - step length 1, offsets +3 and +7 (minor chord)'
		},
		{
			code: 'V',
			name: 'Vibrato',
			description:
				'Modulates pitch up and down. Repeating it on a held note carries the wave on.',
			format: 'VXYZ',
			formatWithTable: 'VXTY',
			stepLength: 'X - ticks per vibrato step (0-F)',
			parameter: 'Y speed, Z depth (0-F)',
			tableDescription: 'speed/depth from table each tick',
			example: 'V158 - step length 1, speed 5, depth 8'
		},
		{
			code: 'W',
			name: 'Sine Vibrato',
			description:
				'Modulates pitch up and down in a smooth sine wave, with finer speeds than V. Repeating it on a held note carries the wave on.',
			format: 'WXYZ',
			formatWithTable: 'WXTY',
			stepLength: 'X - ticks per vibrato step (0-F)',
			parameter: 'Y speed (0 fastest, F slowest), Z depth (0-F). W000 (or any depth 0) stops it',
			tableDescription: 'speed/depth from table each tick',
			example: 'W16C - step length 1, speed 6, depth C'
		},
		{
			code: '1',
			name: 'Slide Down',
			description: 'Gradually decreases pitch.',
			format: '1XYZ',
			formatWithTable: '1XTY',
			stepLength: 'X - ticks per slide step (0-F)',
			parameter: 'YZ - step size (00-FF)',
			tableDescription: 'step size from table each tick',
			example: '1130 - step length 1, step size 30'
		},
		{
			code: '2',
			name: 'Slide Up',
			description: 'Gradually increases pitch. Same shape as slide down (2XYZ / 2XTY).',
			format: '2XYZ',
			formatWithTable: '2XTY',
			stepLength: 'X - ticks per slide step (0-F)',
			parameter: 'YZ - step size (00-FF)',
			tableDescription: 'step size from table each tick',
			example: '2150 - step length 1, step size 50'
		},
		{
			code: 'P',
			name: 'Portamento',
			description:
				'Smoothly slides from the previous note to the current note (PXYZ / PXTY).',
			format: 'PXYZ',
			formatWithTable: 'PXTY',
			stepLength: 'X - ticks per portamento step (0-F)',
			parameter: 'YZ - portamento speed (00-FF)',
			tableDescription: 'speed from table each tick',
			example: 'P30F - step length 3, speed 0F'
		},
		{
			code: '4',
			name: 'Instrument Position',
			description:
				'Starts the instrument from a given tick (4.XY). Every macro moves to that tick, using its own length and loop.',
			format: '4.XY',
			parameter: 'XY - instrument tick to start from (00-FF)',
			example: '4.05 - start instrument from tick 5'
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
			parameter: 'X on duration, Y off duration (0-F)',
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
			stepLength: 'X - ticks per volume step (0-F)',
			parameter: 'Y up per step, Z down per step (0-F)',
			tableDescription: 'slide value from table, using the same step length',
			example: '8203 - step length 2, down 3'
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
		},
		{
			code: 'J',
			name: 'Pattern Jump',
			description: 'Goes to the next pattern after this row (J.XY).',
			format: 'J.XY',
			parameter: 'XY - row to start the next pattern from (00-FF)',
			example: 'J.10 - go to row 16 of the next pattern'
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
					>{#each getFormatSegments(effect.format) as seg, index (index)}
						<span style="color: {seg.color}">{seg.char}</span>{/each}</code>
			</div>

			{#if effect.stepLength}
				<div>
					<span class="font-medium text-[var(--color-app-text-primary)]"
						>Step length:</span>
					<span class="ml-2 text-[var(--color-app-text-secondary)]"
						>{effect.stepLength}</span>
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
						>{#each getFormatSegments(effect.formatWithTable) as seg, index (index)}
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
		<div class="mb-4 text-[var(--color-app-text-secondary)]">
			<p class="mb-2">
				Effects are written in the effect column using the format
				<code class="rounded bg-[var(--color-app-surface-secondary)] px-1 py-0.5 font-mono">
					{#each getFormatSegments('AXYZ') as seg, index (index)}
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
					{#each getFormatSegments('AXTY') as seg, index (index)}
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
			<p class="mb-2">
				Effect parameters are hexadecimal (0-9, A-F). Table ids in
				<code class="font-mono">T</code> syntax use 0-9 and A-Z (for example
				<code class="font-mono">S.TZ</code>). Use
				<code class="rounded bg-[var(--color-app-surface-secondary)] px-1 py-0.5 font-mono"
					>.</code>
				for 0.
			</p>
			<p>
				Step length is how many ticks each step takes. Its value 0 means the same as 1,
				except in slides 1 and 2 with the VortexTracker commands delay style, where the
				slide moves one step and stops. To change the style, open Advanced module settings
				in Details.
			</p>
		</div>

		{@render effectSection('General', true)}

		<div class="space-y-4">
			{#each effects as effect (effect.code)}
				{@render effectCard(effect)}
			{/each}
		</div>

		{#await chipReferences then references}
			{#each references as Reference, index (index)}
				<Reference />
			{/each}
		{/await}

	{#snippet footer()}
		<Button variant="primary" onclick={handleClose}>Close</Button>
	{/snippet}
</ModalPanel>
