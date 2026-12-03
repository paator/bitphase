<script lang="ts">
	import { AY_CHIP } from './core';
	import { EFFECT_COLOR as COLOR } from '../base/effect-reference-format';
</script>

<h2
	class="mt-8 mb-3 border-b border-[var(--color-app-border)] pb-2 text-lg font-bold text-[var(--color-app-text-primary)]">
	{AY_CHIP.name}
</h2>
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
