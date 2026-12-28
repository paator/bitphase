<script lang="ts">
	import {
		channelScopeGroups,
		toggleScopeChannelMute
	} from '../../services/song-session/hardware-channels';
	import type { SongSession } from '../../services/song-session/song-session.svelte';
	import { projectStore } from '../../stores/project.svelte';
	import { settingsStore } from '../../stores/settings.svelte';
	import ChannelOscilloscopes from '../Song/ChannelOscilloscopes.svelte';

	let { session }: { session: SongSession } = $props();

	const scopeGroups = $derived(channelScopeGroups(session.chipProcessors));
</script>

<section
	class="shrink-0 border-b border-[var(--color-app-border)] bg-[var(--color-app-surface)] text-[var(--color-app-text-tertiary)]"
	aria-label="Player">
	{#if projectStore.songs.length > 0}
		<p class="truncate px-3 py-2">
			<span class="font-semibold text-[var(--color-app-text-primary)]">
				{projectStore.settings.title || 'Untitled'}
			</span>
			{projectStore.settings.author}
		</p>
		{#if projectStore.notes}
			<p
				class="phone:landscape:max-h-10 max-h-24 overflow-y-auto px-3 pb-2 text-xs break-words whitespace-pre-wrap select-text">
				{projectStore.notes}
			</p>
		{/if}
		{#if settingsStore.showOscilloscopes}
			<div class="phone:landscape:hidden mt-1">
				<ChannelOscilloscopes
					groups={scopeGroups}
					height={64}
					onChannelClick={(channel) =>
						toggleScopeChannelMute(session.chipProcessors, channel)} />
			</div>
		{/if}
	{/if}
</section>
