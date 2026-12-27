<script lang="ts">
	import RowResizeHandle from '../RowResizeHandle/RowResizeHandle.svelte';
	import RowEditorAddRowButton from './RowEditorAddRowButton.svelte';

	let {
		colSpan,
		rowCount,
		maxRows,
		rowHeightPx,
		onAdd,
		onRowCountChange
	}: {
		colSpan: number;
		rowCount: number;
		maxRows: number;
		rowHeightPx: number;
		onAdd: () => void;
		onRowCountChange: (count: number) => void;
	} = $props();
</script>

<tfoot>
	<tr>
		<td colspan={colSpan} class="px-2 py-1">
			<RowEditorAddRowButton {onAdd} />
		</td>
	</tr>
	<tr>
		<td colspan={colSpan} class="border-t border-[var(--color-app-border)] p-0">
			<RowResizeHandle {rowCount} {onRowCountChange} {rowHeightPx} {maxRows} />
		</td>
	</tr>
</tfoot>
