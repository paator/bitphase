<script lang="ts">
	import IconCarbonArrowsVertical from '~icons/carbon/arrows-vertical';

	let {
		rowCount,
		onRowCountChange,
		rowHeightPx = 32,
		maxRows = 512
	}: {
		rowCount: number;
		onRowCountChange: (count: number) => void;
		rowHeightPx?: number;
		maxRows?: number;
	} = $props();

	let isResizingRows = $state(false);
	let resizeStartY = $state(0);
	let resizeStartCount = $state(0);

	function beginRowResize(e: PointerEvent) {
		isResizingRows = true;
		resizeStartY = e.clientY;
		resizeStartCount = rowCount;
	}

	function handleRowResizeMove(e: PointerEvent) {
		if (!isResizingRows) return;
		const deltaY = e.clientY - resizeStartY;
		const deltaRows = Math.round(deltaY / rowHeightPx);
		const targetCount = Math.max(1, Math.min(maxRows, resizeStartCount + deltaRows));
		onRowCountChange(targetCount);
	}

	function endRowResize() {
		isResizingRows = false;
	}

	$effect(() => {
		if (!isResizingRows) return;
		const onMove = (e: PointerEvent) => handleRowResizeMove(e);
		const onUp = () => endRowResize();
		window.addEventListener('pointermove', onMove);
		window.addEventListener('pointerup', onUp);
		window.addEventListener('pointercancel', onUp);
		return () => {
			window.removeEventListener('pointermove', onMove);
			window.removeEventListener('pointerup', onUp);
			window.removeEventListener('pointercancel', onUp);
		};
	});
</script>

<div
	class="flex cursor-ns-resize touch-none items-center justify-center py-1 text-[var(--color-app-text-muted)] transition-colors hover:bg-[var(--color-app-surface-hover)] hover:text-[var(--color-app-text-secondary)] {isResizingRows
		? 'bg-[var(--color-app-surface-hover)]'
		: ''}"
	role="button"
	tabindex="0"
	aria-label="Drag to add or remove rows"
	title="Drag to add or remove rows"
	onpointerdown={beginRowResize}
	onmousedown={(e) => e.preventDefault()}
	ontouchend={(e) => e.preventDefault()}
	onkeydown={(e) => {
		if (e.key === 'Enter' || e.key === ' ') {
			e.preventDefault();
		}
	}}>
	<div class="phone:sticky phone:inset-x-2 flex items-center gap-1 pointer-coarse:py-1.5">
		<IconCarbonArrowsVertical class="h-3 w-3" />
		<span class="text-[0.65rem]">{rowCount} {rowCount === 1 ? 'row' : 'rows'}</span>
	</div>
</div>
