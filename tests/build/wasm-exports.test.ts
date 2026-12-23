import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

// build-wasm.sh and build-wasm.ps1 each keep their own export lists, and only the
// Windows build runs the .ps1, so a symbol missing there fails nowhere else.
function exportsByModule(script: string): Record<string, string[]> {
	const source = readFileSync(resolve(process.cwd(), script), 'utf-8');
	const commands = source.matchAll(/([\w-]+\.wasm)[\s\S]*?EXPORTED_FUNCTIONS=[^[]*\[([^\]]*)\]/g);
	return Object.fromEntries(
		[...commands].map(([, module, list]) => [module, list.match(/_\w+/g)!.sort()])
	);
}

describe('wasm build scripts', () => {
	const unix = exportsByModule('build-wasm.sh');
	const windows = exportsByModule('build-wasm.ps1');

	it('build the same modules', () => {
		expect(Object.keys(unix)).toHaveLength(4);
		expect(Object.keys(windows)).toEqual(Object.keys(unix));
	});

	it.each(Object.keys(unix))('export the same functions from %s', (module) => {
		expect(windows[module]).toEqual(unix[module]);
	});
});
