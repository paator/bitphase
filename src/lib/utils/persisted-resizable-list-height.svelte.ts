export function createPersistedResizableListHeight(options: {
	storageKey: string;
	min: number;
	max: number;
	defaultHeight: number;
}) {
	const { storageKey, min, max, defaultHeight } = options;

	let listHeight = $state(
		Math.min(
			max,
			Math.max(
				min,
				parseInt(localStorage.getItem(storageKey) ?? '', 10) || defaultHeight
			)
		)
	);

	let isResizing = $state(false);
	let resizeStartY = $state(0);
	let resizeStartHeight = $state(0);

	function beginResize(e: PointerEvent) {
		e.preventDefault();
		isResizing = true;
		resizeStartY = e.clientY;
		resizeStartHeight = listHeight;
	}

	function handleMove(e: PointerEvent) {
		if (!isResizing) return;
		const deltaY = e.clientY - resizeStartY;
		const newHeight = Math.max(min, Math.min(max, resizeStartHeight + deltaY));
		listHeight = newHeight;
		localStorage.setItem(storageKey, String(newHeight));
	}

	function endResize() {
		isResizing = false;
	}

	$effect(() => {
		if (!isResizing) return;
		document.body.style.cursor = 'ns-resize';
		document.body.style.userSelect = 'none';
		window.addEventListener('pointermove', handleMove);
		window.addEventListener('pointerup', endResize);
		window.addEventListener('pointercancel', endResize);
		return () => {
			document.body.style.cursor = '';
			document.body.style.userSelect = '';
			window.removeEventListener('pointermove', handleMove);
			window.removeEventListener('pointerup', endResize);
			window.removeEventListener('pointercancel', endResize);
		};
	});

	return {
		get listHeight() {
			return listHeight;
		},
		get isResizing() {
			return isResizing;
		},
		beginResize
	};
}
