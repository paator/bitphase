<script lang="ts">
	import { NES_CHIP } from './core';
	import { EFFECT_COLOR as COLOR } from '../base/effect-reference-format';
</script>

<h2
	class="mt-8 mb-3 border-b border-[var(--color-app-border)] pb-2 text-lg font-bold text-[var(--color-app-text-primary)]">
	{NES_CHIP.name}
</h2>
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
