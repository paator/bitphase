<script lang="ts">
	import Button from '../Button/Button.svelte';
	import { ModalPanel } from '../ModalPanel';
	import { AlertBanner } from '../AlertBanner';
	import type { ChipSchema } from '../../chips/base/schema';
	import type { UserScript } from '../../services/user-scripts/types';
	import { userScriptsStore } from '../../stores/user-scripts.svelte';
	import ScriptEditorModal from './ScriptEditorModal.svelte';
	import { open } from '../../services/modal/modal-service';
	import { downloadFile } from '../../utils/file-download';

	let {
		resolve,
		dismiss,
		hasSelection = false,
		schema,
		channelLabels
	} = $props<{
		resolve?: (script?: UserScript) => void;
		dismiss?: () => void;
		hasSelection?: boolean;
		schema?: ChipSchema;
		channelLabels?: string[];
	}>();

	let selectedScript = $state<UserScript | null>(null);
	let searchQuery = $state('');

	const filteredScripts = $derived.by(() => {
		let scripts = userScriptsStore.scripts;

		if (searchQuery.trim()) {
			const query = searchQuery.toLowerCase();
			scripts = scripts.filter(
				(s) =>
					s.name.toLowerCase().includes(query) ||
					s.description.toLowerCase().includes(query)
			);
		}

		return scripts;
	});

	function handleApply() {
		if (selectedScript) {
			resolve?.(selectedScript);
		}
	}

	function handleCancel() {
		resolve?.(undefined);
	}

	function selectScript(script: UserScript) {
		selectedScript = script;
	}

	function handleDoubleClick(script: UserScript) {
		selectedScript = script;
		handleApply();
	}

	async function handleNewScript() {
		const result = await open(ScriptEditorModal, { isNew: true, schema, channelLabels });
		if (result) {
			userScriptsStore.add(result);
			selectedScript = result;
		}
	}

	async function handleEditScript() {
		if (!selectedScript || userScriptsStore.isBuiltIn(selectedScript.id)) return;
		const result = await open(ScriptEditorModal, {
			script: selectedScript,
			isNew: false,
			schema,
			channelLabels
		});
		if (result) {
			userScriptsStore.update(result);
			selectedScript = result;
		}
	}

	function handleDeleteScript() {
		if (!selectedScript || userScriptsStore.isBuiltIn(selectedScript.id)) return;
		userScriptsStore.remove(selectedScript.id);
		selectedScript = null;
	}

	function handleExportScript() {
		if (!selectedScript) return;
		const json = userScriptsStore.exportScript(selectedScript);
		const blob = new Blob([json], { type: 'application/json' });
		downloadFile(blob, `${selectedScript.id}.json`);
	}

	function handleImportScript() {
		const input = document.createElement('input');
		input.type = 'file';
		input.accept = '.json';
		input.onchange = async (e) => {
			const file = (e.target as HTMLInputElement).files?.[0];
			if (!file) return;
			const text = await file.text();
			const script = userScriptsStore.importScript(text);
			if (script) {
				userScriptsStore.add(script);
				selectedScript = script;
			}
		};
		input.click();
	}

	const isBuiltIn = $derived(
		selectedScript ? userScriptsStore.isBuiltIn(selectedScript.id) : false
	);
</script>

<ModalPanel title="Apply Script" width="w-[450px]" bodyClass="min-h-0 flex-1 overflow-y-auto">
	{#snippet headerActions()}
		<Button variant="ghost" size="sm" onclick={handleImportScript} title="Import script">
			Import
		</Button>
		<Button variant="ghost" size="sm" onclick={handleNewScript} title="Create new script">
			+ New
		</Button>
	{/snippet}

	{#snippet children()}
		{#if !hasSelection}
			<AlertBanner variant="callout">
				Select a region in the pattern editor first to apply a script.
			</AlertBanner>
		{/if}

		<div class="p-4">
			<div class="mb-2">
				<input
					type="text"
					bind:value={searchQuery}
					placeholder="Search scripts..."
					class="w-full rounded border border-[var(--color-app-border)] bg-[var(--color-app-surface-secondary)] px-2 py-1.5 text-xs text-[var(--color-app-text-primary)] placeholder-[var(--color-app-text-tertiary)] focus:border-[var(--color-app-primary)] focus:outline-none" />
			</div>

			<div
				class="h-48 overflow-y-auto rounded border border-[var(--color-app-border)] bg-[var(--color-app-surface-secondary)]">
				{#each filteredScripts as script (script.id)}
					<button
						class="w-full cursor-pointer border-b border-[var(--color-app-border)] px-3 py-2 text-left transition-colors last:border-b-0 {selectedScript?.id ===
						script.id
							? 'border-l-2 border-l-[var(--color-app-primary)] bg-[var(--color-app-surface-active)]'
							: 'border-l-2 border-l-transparent hover:bg-[var(--color-app-surface)]'}"
						onclick={() => selectScript(script)}
						ondblclick={() => handleDoubleClick(script)}>
						<div class="flex items-center gap-2">
							<span
								class="text-xs font-medium {selectedScript?.id === script.id
									? 'text-[var(--color-app-primary)]'
									: 'text-[var(--color-app-text-primary)]'}">
								{script.name}
							</span>
							{#if userScriptsStore.isBuiltIn(script.id)}
								<span
									class="rounded bg-[var(--color-app-surface)] px-1 py-0.5 text-[10px] text-[var(--color-app-text-tertiary)]">
									built-in
								</span>
							{/if}
						</div>
						<div class="mt-0.5 text-xs text-[var(--color-app-text-tertiary)]">
							{script.description}
						</div>
					</button>
				{:else}
					<div class="flex h-full items-center justify-center">
						<p class="text-xs text-[var(--color-app-text-tertiary)]">
							No scripts found
						</p>
					</div>
				{/each}
			</div>

			{#if selectedScript}
				<div class="mt-2 flex gap-1">
					<Button
						variant="ghost"
						size="sm"
						onclick={handleEditScript}
						disabled={isBuiltIn}
						title={isBuiltIn ? 'Cannot edit built-in scripts' : 'Edit script'}>
						Edit
					</Button>
					<Button
						variant="ghost"
						size="sm"
						onclick={handleExportScript}
						title="Export script">
						Export
					</Button>
					<Button
						variant="destructive"
						size="sm"
						onclick={handleDeleteScript}
						disabled={isBuiltIn}
						title={isBuiltIn ? 'Cannot delete built-in scripts' : 'Delete script'}>
						Delete
					</Button>
				</div>
			{/if}
		</div>
	{/snippet}

	{#snippet footer()}
		<Button variant="secondary" onclick={handleCancel}>Cancel</Button>
		<Button variant="primary" onclick={handleApply} disabled={!selectedScript || !hasSelection}>
			Apply
		</Button>
	{/snippet}
</ModalPanel>
