<script lang="ts">
	import Button from '../Button/Button.svelte';
	import { ModalPanel } from '../ModalPanel';

	let { resolve }: { resolve?: () => void } = $props();
</script>

<ModalPanel title="Touch controls" width="w-96">
	{#snippet children()}
		<dl
			class="space-y-3 text-sm [&_dd]:text-[var(--color-app-text-tertiary)] [&_dt]:font-semibold">
			<div>
				<dt>Pattern</dt>
				<dd>
					Tap a cell to choose its keyboard. Swipe up or down to move through rows, or
					sideways to see other channels. Hold a cell, then drag to select a block.
				</dd>
			</div>
			<div>
				<dt>Channels</dt>
				<dd>
					Tap a channel name to mute or unmute it. Hold it to play solo or unmute all.
					Pause playback and hold a channel name to add or remove virtual channels or
					assign roles where supported. PT3 mode has no virtual channels.
				</dd>
			</div>
			<div>
				<dt>Order</dt>
				<dd>
					Swipe the number strip to browse. Tap a position to jump there. Hold and drag to
					move it. Tap the pattern grid to return to note entry.
				</dd>
			</div>
			<div>
				<dt>Player and volume</dt>
				<dd>
					Tap Player beside the order strip to hide the keyboard. Tap Edit to bring it
					back. Use the speaker to change volume in either mode.
				</dd>
			</div>
			<div>
				<dt>Instruments and tables</dt>
				<dd>
					Tap a row number in the classic AY editor to set the loop, trim or delete. Hold
					and drag to paint values in tables and classic AY grids. Slide across the
					preview piano to try different notes.
				</dd>
			</div>
		</dl>
	{/snippet}
	{#snippet footer()}
		<Button variant="primary" onclick={() => resolve?.()}>Got it</Button>
	{/snippet}
</ModalPanel>
