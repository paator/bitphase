<script lang="ts">
	import { effectFormatSegments } from '../base/effect-reference-format';
	import type { FmEffectDescription } from './effects';

	let {
		name,
		intro,
		commands
	}: { name: string; intro: string; commands: readonly FmEffectDescription[] } = $props();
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
	{name}
</h2>
<p class="mb-4 text-[var(--color-app-text-secondary)]">{intro}</p>

<div class="space-y-4">
	{#each commands as command (command.code)}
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
					{@render format(`${command.code}TY`)}
				</div>
				{@render detail('Parameter', command.parameter)}
				{@render detail('Table', command.table)}
				{@render detail('Example', command.example)}
			</div>
		</div>
	{/each}
</div>
