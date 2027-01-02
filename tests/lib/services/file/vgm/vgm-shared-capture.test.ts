import { describe, expect, it } from 'vitest';
import { captureVgmProject } from '@/lib/services/file/vgm/vgm-shared-capture';
import { generateVgmBuffer } from '@/lib/services/file/vgm/vgm-export';
import { AY_VGM_CODEC } from '@/lib/services/file/vgm/chips/ay-vgm-codec';
import { NES_VGM_CODEC } from '@/lib/services/file/vgm/chips/nes-vgm-codec';
import { SAA_VGM_CODEC } from '@/lib/services/file/vgm/chips/saa-vgm-codec';
import type { Project } from '@/lib/models/project';

function songStub(overrides: Record<string, unknown> = {}) {
	return {
		chipType: 'ay',
		chipFrequency: 1773400,
		interruptFrequency: 50,
		initialSpeed: 6,
		patterns: [{ id: 0, length: 1 }],
		tuningTable: [],
		...overrides
	};
}

describe('vgm-shared-capture validation', () => {
	it('rejects songs with mismatched interrupt frequencies', async () => {
		const project = {
			name: 'test',
			patternOrder: [0],
			loopPointId: 0,
			songs: [
				songStub({ interruptFrequency: 50 }),
				songStub({ chipType: 'nes', interruptFrequency: 60 })
			],
			instruments: [],
			tables: []
		} as unknown as Project;

		await expect(
			captureVgmProject(project, [
				{ codec: AY_VGM_CODEC, songIndices: [0] },
				{ codec: NES_VGM_CODEC, songIndices: [1] }
			])
		).rejects.toThrow(/same interrupt frequency/);
	});

	it('applies the interrupt-frequency check to dual AY captures', async () => {
		const project = {
			name: 'test',
			patternOrder: [0],
			loopPointId: 0,
			songs: [songStub({ interruptFrequency: 50 }), songStub({ interruptFrequency: 60 })],
			instruments: [],
			tables: []
		} as unknown as Project;

		await expect(
			captureVgmProject(project, [{ codec: AY_VGM_CODEC, songIndices: [0, 1] }])
		).rejects.toThrow(/same interrupt frequency/);
	});

	it('rejects dual AY with mismatched clocks', async () => {
		const project = {
			name: 'test',
			patternOrder: [0],
			loopPointId: 0,
			songs: [songStub({ chipFrequency: 1773400 }), songStub({ chipFrequency: 2000000 })],
			instruments: [],
			tables: []
		} as unknown as Project;

		await expect(
			captureVgmProject(project, [{ codec: AY_VGM_CODEC, songIndices: [0, 1] }])
		).rejects.toThrow(/matching chip frequencies/);
	});

	it('rejects dual SAA with mismatched clocks', async () => {
		const project = {
			name: 'test',
			patternOrder: [0],
			loopPointId: 0,
			songs: [
				songStub({ chipType: 'saa', chipFrequency: 8_000_000 }),
				songStub({ chipType: 'saa', chipFrequency: 7_159_090 })
			],
			instruments: [],
			tables: []
		} as unknown as Project;

		await expect(
			captureVgmProject(project, [{ codec: SAA_VGM_CODEC, songIndices: [0, 1] }])
		).rejects.toThrow(/dual SAA/);
	});

	it('rejects a project that includes a chip without a VGM codec', async () => {
		const project = {
			name: 'test',
			patternOrder: [0],
			loopPointId: 0,
			songs: [songStub(), songStub({ chipType: 'sid', settingsScope: 'sid' })],
			instruments: [],
			tables: []
		} as unknown as Project;

		await expect(generateVgmBuffer(project)).rejects.toThrow(/does not support chip "sid"/);
	});

	it('rejects a selection without songs', async () => {
		const project = {
			name: 'test',
			patternOrder: [0],
			loopPointId: 0,
			songs: [],
			instruments: [],
			tables: []
		} as unknown as Project;

		await expect(
			captureVgmProject(project, [{ codec: AY_VGM_CODEC, songIndices: [] }])
		).rejects.toThrow(/No VGM-compatible chips/);
	});
});
