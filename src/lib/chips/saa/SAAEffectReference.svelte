<script lang="ts">
	import { SAA_CHIP } from './core';
	import { EFFECT_COLOR as COLOR } from '../base/effect-reference-format';
</script>

<h2
	class="mt-8 mb-3 border-b border-[var(--color-app-border)] pb-2 text-lg font-bold text-[var(--color-app-text-primary)]">
	{SAA_CHIP.name}
</h2>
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
