<script lang="ts">
	import type { Component } from 'svelte';
	import IconCarbonDataTable from '~icons/carbon/data-table';
	import IconCarbonInformationSquare from '~icons/carbon/information-square';
	import IconCarbonListNumbered from '~icons/carbon/list-numbered';
	import IconCarbonRenew from '~icons/carbon/renew';
	import IconCarbonWaveform from '~icons/carbon/waveform';
	import { tableTerm } from '../../chips/ay/pt3-names';
	import { open } from '../../services/modal/modal-service';
	import TouchControls from './TouchControls.svelte';
	import { ACTION_TOUCH_CONTROLS } from '../../config/app-menu';
	import { getDemoMenuItems } from '../../config/demo-songs';
	import { ACTION_OPEN_ANY } from '../../services/file/project/file-import';
	import { projectOpeningStore } from '../../stores/project-opening.svelte';
	import { projectStore } from '../../stores/project.svelte';
	import type { MenuItem } from '../Menu/types';
	import PhoneDetails from './PhoneDetails.svelte';
	import PhoneInstruments from './PhoneInstruments.svelte';
	import PhoneMenu from './PhoneMenu.svelte';
	import PhonePattern from './PhonePattern.svelte';
	import PhonePlayer from './PhonePlayer.svelte';
	import PhoneStart from './PhoneStart.svelte';
	import PhoneTables from './PhoneTables.svelte';
	import PhoneToolbar from './PhoneToolbar.svelte';
	import type { PhoneScreenId, PhoneScreenProps } from './types';

	let {
		session,
		menuItems,
		patternEditor = $bindable(),
		onaction
	}: Pick<PhoneScreenProps, 'session' | 'patternEditor' | 'onaction'> & {
		menuItems: MenuItem[];
	} = $props();

	/** Each entry becomes a tab. */
	const screens: {
		id: PhoneScreenId;
		label: string;
		icon: Component<{ class?: string }>;
		component: Component<PhoneScreenProps, object, '' | 'patternEditor'>;
	}[] = $derived([
		{ id: 'pattern', label: 'Pattern', icon: IconCarbonDataTable, component: PhonePattern },
		{
			id: 'instruments',
			label: 'Instruments',
			icon: IconCarbonWaveform,
			component: PhoneInstruments
		},
		{
			id: 'tables',
			label: `${tableTerm(projectStore.pt3Mode)}s`,
			icon: IconCarbonListNumbered,
			component: PhoneTables
		},
		{
			id: 'details',
			label: 'Details',
			icon: IconCarbonInformationSquare,
			component: PhoneDetails
		}
	]);

	const demoItems = getDemoMenuItems();
	const songOpeningActions = new Set([ACTION_OPEN_ANY, ...demoItems.map(({ action }) => action)]);

	let activeId = $state<PhoneScreenId>('pattern');
	let showsMenu = $state(false);
	let showsPlayer = $state(false);

	const Screen = $derived((screens.find(({ id }) => id === activeId) ?? screens[0]).component);

	const openingLabel = $derived.by(() => {
		const { action } = projectOpeningStore;
		if (action === null) return null;
		return demoItems.find((item) => item.action === action)?.label ?? 'your file';
	});

	$effect(() => {
		// Loads the editors with the song, so that the Instruments tab and its keyboard open ready.
		for (const { chip } of session.chipProcessors) {
			void Promise.allSettled([chip.loadPreviewRow?.(), chip.loadInstrumentEditor?.()]);
		}
	});

	async function select(action: string): Promise<void> {
		if (projectOpeningStore.action !== null) return;
		showsMenu = false;
		if (action === ACTION_TOUCH_CONTROLS) {
			await open(TouchControls, {}).catch(() => undefined);
			return;
		}
		const songsBefore = projectStore.songs;
		await onaction({ action });
		if (action === 'new-project' && !projectStore.songs.length) {
			showsPlayer = false;
			activeId = 'pattern';
		}
		if (!songOpeningActions.has(action)) return;
		if (projectStore.songs === songsBefore || projectStore.songs.length === 0) return;
		activeId = 'pattern';
		showsPlayer = true;
		session.playFromCursor();
	}
</script>

{#snippet tabs(className: string)}
	<div role="tablist" class={className}>
		{#each screens as { id, label, icon: Icon } (id)}
			<button
				type="button"
				role="tab"
				aria-selected={activeId === id}
				class={[
					'flex h-full min-w-0 flex-auto flex-col items-center justify-center gap-0.5 border-b-2 px-1 text-[11px]',
					activeId === id
						? 'border-[var(--color-app-primary)] text-[var(--color-app-text-primary)]'
						: 'border-transparent text-[var(--color-app-text-muted)]'
				]}
				onclick={() => {
					activeId = id;
					showsMenu = false;
				}}>
				<Icon class="h-4 w-4 shrink-0" />
				<span class="max-w-full truncate">{label}</span>
			</button>
		{/each}
	</div>
{/snippet}

<div class="flex h-full touch-manipulation flex-col select-none [&_input]:select-text">
	<PhoneToolbar {session} bind:showsMenu onaction={(action) => void onaction({ action })}>
		{@render tabs('hidden h-11 min-w-0 phone:landscape:flex')}
	</PhoneToolbar>
	<div class="relative flex min-h-0 flex-1 flex-col">
		<div role="status" class="absolute inset-x-0 top-0 z-40 text-sm">
			{#if openingLabel !== null}
				<p
					class="flex items-center gap-2 border-b border-[var(--color-app-border)] bg-[var(--color-app-surface)] px-4 py-2">
					<IconCarbonRenew class="h-4 w-4 shrink-0 animate-spin" />
					<span class="min-w-0 truncate">Loading {openingLabel}…</span>
				</p>
			{/if}
		</div>
		{#if showsMenu}
			<PhoneMenu items={menuItems} onselect={select} />
		{/if}
		{#if showsPlayer && activeId === 'pattern' && projectStore.songs.length > 0}
			<PhonePlayer {session} />
		{/if}
		<div class="min-h-0 flex-1">
			{#if projectStore.songs.length === 0}
				<PhoneStart onselect={select} />
			{:else}
				{#key session.editorRevision}
					<Screen
						bind:patternEditor
						{session}
						{showsPlayer}
						ontoggleplayer={() => (showsPlayer = !showsPlayer)}
						{onaction} />
				{/key}
			{/if}
		</div>
	</div>
	{@render tabs(
		'flex h-12 shrink-0 border-t border-[var(--color-app-border)] bg-[var(--color-app-surface)] phone:landscape:hidden'
	)}
</div>
