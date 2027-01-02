<script lang="ts">
	import type { Component } from 'svelte';
	import type { ChipProcessor } from '../../chips/base/processor';
	import { partLanes } from '../../chips/composite/part-lanes';
	import {
		readPlaybackDebugValue,
		type ChipPlaybackDebugSpec,
		type ChipPlaybackDebugState,
		type PlaybackDebugMetricIcon
	} from '../../chips/base/playback-debug';
	import { playbackToneDebugStore } from '../../stores/playback-tone-debug.svelte';
	import { projectStore } from '../../stores/project.svelte';
	import IconCarbonActivity from '~icons/carbon/activity';
	import IconCarbonChartWinLoss from '~icons/carbon/chart-win-loss';
	import IconCarbonMusic from '~icons/carbon/music';

	let { chipProcessors }: { chipProcessors: ChipProcessor[] } = $props();

	type ChannelColumn = {
		label: string;
		channelIndex: number;
	};

	type ChipDebugSection = {
		slotIndex: number;
		chipName: string;
		showChipName: boolean;
		debugSpec: ChipPlaybackDebugSpec;
		columns: ChannelColumn[];
		playbackDebug: ChipPlaybackDebugState | undefined;
	};

	const metricIcons: Record<PlaybackDebugMetricIcon, Component<{ class?: string }>> = {
		tone: IconCarbonMusic,
		sid: IconCarbonChartWinLoss,
		sync: IconCarbonActivity
	};

	const chipSections = $derived.by((): ChipDebugSection[] => {
		const multiSong = projectStore.songs.length > 1;
		const sections: ChipDebugSection[] = [];

		let slotIndex = 0;
		chipProcessors.forEach((chipProcessor, chipIndex) => {
			const song = projectStore.songs[chipIndex];
			const schema = song?.getSchema();
			const songLabels = song?.getEffectiveChannelLabels() ?? [];
			const lanes = schema ? partLanes(schema, song.virtualChannelMap) : [];

			chipProcessor.slots.forEach(({ processor }, part) => {
				const playbackDebug = playbackToneDebugStore.allChipPlaybackDebug[slotIndex++];
				const debugSpec = processor.chip.playbackDebug;
				if (!debugSpec || !song) return;

				const labels = songLabels.slice(lanes[part]?.start ?? 0, lanes[part]?.end);
				const count = Math.max(
					labels.length,
					...debugSpec.metrics.map(
						(metric) => playbackDebug?.series[metric.key]?.length ?? 0
					)
				);

				const columns: ChannelColumn[] = [];
				for (let channelIndex = 0; channelIndex < count; channelIndex++) {
					const baseLabel = labels[channelIndex] ?? String(channelIndex + 1);
					columns.push({
						label: multiSong ? `${chipIndex + 1}${baseLabel}` : baseLabel,
						channelIndex
					});
				}

				sections.push({
					slotIndex: slotIndex - 1,
					chipName: processor.chip.name,
					showChipName: multiSong || chipProcessor.slots.length > 1,
					debugSpec,
					columns,
					playbackDebug
				});
			});
		});

		return sections;
	});

	function hzCellClass(hz: number | null, accentClass: string): string {
		if (hz === null || hz <= 0) {
			return 'text-[var(--color-app-text-muted)]/35';
		}
		return `tabular-nums ${accentClass}`;
	}

	function formatRegisterByte(value: number): string {
		return (value & 0xff).toString(16).toUpperCase().padStart(2, '0');
	}
</script>

{#if chipSections.length > 0}
	<div class="shrink-0 px-2 pb-1 pt-0.5">
		<div
			class="overflow-hidden rounded border border-[var(--color-app-border)] bg-[var(--color-app-surface-secondary)]">
			<div class="overflow-x-auto px-1.5 py-1 font-sans text-[11px] leading-tight">
				{#each chipSections as section (section.slotIndex)}
					<div
						class={section.slotIndex > 0
							? 'mt-1 border-t border-[var(--color-app-border)]/60 pt-1'
							: ''}>
						{#if section.showChipName}
							<div
								class="mb-0.5 px-0.5 text-[10px] font-semibold uppercase tracking-wide text-[var(--color-app-text-muted)]">
								{section.chipName}
							</div>
						{/if}

						{#if section.columns.length > 0}
							<div
								class="grid min-w-max gap-x-0.5 gap-y-0"
								style="grid-template-columns: 6.25rem repeat({section.columns.length}, minmax(3.25rem, 1fr));">
								<div></div>
								{#each section.columns as column (column.label)}
									<div
										class="truncate px-0.5 text-center font-semibold text-[var(--color-pattern-note)]">
										{column.label}
									</div>
								{/each}

								{#each section.debugSpec.metrics as metric (metric.key)}
									{@const MetricIcon = metricIcons[metric.icon]}
									<div
										class="flex items-center gap-0.5 px-0.5 text-[var(--color-app-text-muted)]">
										<MetricIcon class="h-3 w-3 shrink-0 {metric.accentClass}" />
										<span class="whitespace-nowrap">{metric.label}</span>
									</div>
									{#each section.columns as column (metric.key + column.label)}
										{@const hz = readPlaybackDebugValue(
											section.playbackDebug,
											metric.key,
											column.channelIndex
										)}
										<div class="px-0.5 text-center {hzCellClass(hz, metric.accentClass)}">
											{metric.formatHz(hz)}
										</div>
									{/each}
								{/each}
							</div>
						{/if}

						{#if section.debugSpec.registers}
							{@const registerSpec = section.debugSpec.registers}
							{@const registers = registerSpec.normalizeRegisters(
								section.playbackDebug?.registers
							)}
							<div
								class={section.columns.length > 0
									? 'mt-1 border-t border-[var(--color-app-border)]/40 pt-1'
									: ''}>
								<div
									class="grid gap-x-0.5 gap-y-0"
									style="grid-template-columns: repeat({registerSpec.count}, minmax(1.625rem, 1fr));">
									{#each Array.from({ length: registerSpec.count }, (_, regIndex) => regIndex) as regIndex (regIndex)}
										<div
											class="px-0.5 text-center text-[var(--color-app-text-muted)]"
											title={registerSpec.names[regIndex]}>
											{regIndex}
										</div>
									{/each}
									{#each Array.from({ length: registerSpec.count }, (_, regIndex) => regIndex) as regIndex (regIndex + 'v')}
										<div
											class="px-0.5 text-center tabular-nums text-[var(--color-pattern-effect)]"
											title={registerSpec.names[regIndex]}>
											{formatRegisterByte(registers[regIndex] ?? 0)}
										</div>
									{/each}
								</div>
							</div>
						{/if}
					</div>
				{/each}
			</div>
		</div>
	</div>
{/if}
