<script lang="ts">
	import { PT3_MODE_SETTING } from '../../chips/ay/song-settings';
	import { CommandDelayStyle, parseCommandDelayStyle } from '../../models/command-delay-style';
	import { COMMAND_DELAY_STYLE_FIELD } from '../../models/project-fields';
	import Button from '../Button/Button.svelte';
	import CardElement from '../Card/CardElement.svelte';
	import DynamicField from '../Details/DynamicField.svelte';
	import { ModalPanel } from '../ModalPanel';

	const STYLE_DESCRIPTIONS: Record<CommandDelayStyle, string> = {
		[CommandDelayStyle.Bitphase]:
			'Step length 0 means the same as 1 in every command, so slides 1 and 2 move every tick.',
		[CommandDelayStyle.VortexTracker]:
			'Slides 1 and 2 with step length 0 move one step and stop, as in Vortex Tracker. In other commands 0 means the same as 1.'
	};

	let {
		commandDelayStyle,
		pt3Mode,
		affectedSlideCount,
		resolve
	}: {
		commandDelayStyle: CommandDelayStyle;
		pt3Mode: boolean;
		affectedSlideCount: number;
		resolve?: (style?: CommandDelayStyle) => void;
	} = $props();

	let selectedStyle = $derived(commandDelayStyle);
	const changesSlides = $derived(selectedStyle !== commandDelayStyle && affectedSlideCount > 0);
</script>

<ModalPanel title="Advanced Module Settings" width="w-[460px]" compact>
	{#snippet children()}
		<div
			class="flex flex-col gap-2.5 text-xs leading-normal text-[var(--color-app-text-secondary)]">
			<CardElement label={COMMAND_DELAY_STYLE_FIELD.label}>
				<DynamicField
					setting={COMMAND_DELAY_STYLE_FIELD}
					context={{ [PT3_MODE_SETTING]: pt3Mode }}
					bind:value={
						() => selectedStyle,
						(value) => (selectedStyle = parseCommandDelayStyle(value))
					} />
			</CardElement>
			<p>{STYLE_DESCRIPTIONS[selectedStyle]}</p>
			{#if pt3Mode}
				<p>PT3 compatibility mode always uses the VortexTracker style.</p>
			{/if}
			{#if changesSlides}
				<p
					class="border-l-2 border-[var(--color-app-primary)] pl-2 text-[var(--color-app-text-primary)]">
					Slides 1 and 2 with step length 0 will sound different ({affectedSlideCount} in this
					project). You can undo this change.
				</p>
			{/if}
		</div>
	{/snippet}

	{#snippet footer()}
		<Button variant="secondary" onclick={() => resolve?.()}>Cancel</Button>
		<Button variant="primary" disabled={pt3Mode} onclick={() => resolve?.(selectedStyle)}
			>Apply</Button>
	{/snippet}
</ModalPanel>
