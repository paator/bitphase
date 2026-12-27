export function opllWasmImports() {
	return {
		env: { emscripten_notify_memory_growth: () => {} },
		wasi_snapshot_preview1: new Proxy({}, { get: () => () => 0 })
	};
}
