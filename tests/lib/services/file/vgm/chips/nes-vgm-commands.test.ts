import { describe, expect, it } from 'vitest';
import {
	appendNesDpcmTrigger,
	appendNesRegisterDiffs,
	VGM_CMD_NES_APU
} from '@/lib/services/file/vgm/chips/nes-vgm-commands';

describe('appendNesRegisterDiffs', () => {
	it('writes $4015 before channel regs and reloads length on enable', () => {
		const previous = new Array(0x16).fill(0);
		const next = new Array(0x16).fill(0);
		next[0x0c] = 0x1c;
		next[0x0e] = 0x05;
		next[0x0f] = 0x78;
		next[0x15] = 0x08;

		const commands: number[] = [];
		appendNesRegisterDiffs(commands, previous, next, 0);

		expect(commands.slice(0, 3)).toEqual([VGM_CMD_NES_APU, 0x15, 0x08]);
		expect(commands).toContain(0x0c);
		expect(commands).toContain(0x0e);
		expect(commands).toContain(0x0f);

		const lengthWrites = [];
		for (let i = 0; i < commands.length; i += 3) {
			if (commands[i + 1] === 0x0f) {
				lengthWrites.push(i);
			}
		}
		expect(lengthWrites.length).toBe(2);
		expect(lengthWrites[0]!).toBeGreaterThan(0);
		expect(commands[lengthWrites[1]!]!).toBe(VGM_CMD_NES_APU);
		expect(commands[lengthWrites[1]! + 1]).toBe(0x0f);
		expect(commands[lengthWrites[1]! + 2]).toBe(0x78);
	});

	it('writes a length register again when the capture marks it for reload', () => {
		const previous = new Array(0x16).fill(0);
		previous[0x08] = 0;
		previous[0x0a] = 0x42;
		previous[0x0b] = 0x78;
		previous[0x15] = 0x0f;
		const next = previous.slice();
		next[0x08] = 0xff;

		const commands: number[] = [];
		appendNesRegisterDiffs(commands, previous, next, 0, [0x0b]);

		const writes: Array<[number, number]> = [];
		for (let i = 0; i < commands.length; i += 3) {
			writes.push([commands[i + 1]!, commands[i + 2]!]);
		}
		const linearAt = writes.findIndex(([addr]) => addr === 0x08);
		const lengthAt = writes.findIndex(([addr]) => addr === 0x0b);
		expect(writes[linearAt]).toEqual([0x08, 0xff]);
		expect(lengthAt).toBeGreaterThan(linearAt);
		expect(writes[lengthAt]).toEqual([0x0b, 0x78]);
	});

	it('does not rewrite a length register that the capture left unmarked', () => {
		const previous = new Array(0x16).fill(0);
		previous[0x08] = 0xff;
		previous[0x0a] = 0x42;
		previous[0x0b] = 0x78;
		previous[0x15] = 0x0f;

		const commands: number[] = [];
		appendNesRegisterDiffs(commands, previous, previous.slice(), 0, []);

		expect(commands).toEqual([]);
	});
});

describe('appendNesDpcmTrigger', () => {
	it('writes the sample into NES RAM at $C000 and restarts the DMC', () => {
		const previous = new Array(0x16).fill(0);
		previous[0x15] = 0x1f;
		const next = new Array(0x16).fill(0);
		next[0x10] = 0x0f;
		next[0x11] = -1;
		next[0x12] = 0;
		next[0x13] = 0;
		next[0x15] = 0x1f;

		const commands: number[] = [];
		appendNesDpcmTrigger(commands, previous, next, 0, new Uint8Array([0xaa]));

		expect(commands.slice(0, 12)).toEqual([
			0x67,
			0x66,
			0xc2,
			3,
			0,
			0,
			0,
			0x00,
			0xc0,
			0xaa,
			VGM_CMD_NES_APU,
			0x10
		]);
		expect(commands).toContain(0x0f);
		const statusWrites = [];
		for (let i = 0; i < commands.length; i++) {
			if (commands[i] === VGM_CMD_NES_APU && commands[i + 1] === 0x15) {
				statusWrites.push(commands[i + 2]);
			}
		}
		expect(statusWrites).toEqual([0x0f, 0x1f]);
	});
});
