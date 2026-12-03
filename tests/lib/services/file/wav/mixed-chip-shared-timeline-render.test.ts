import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { FileSystemResourceLoader } from '../../../../../cli/resource-loader-node';
import { AY_CHIP } from '@/lib/chips/ay/core';
import { NES_CHIP } from '@/lib/chips/nes/core';
import { SAA_CHIP } from '@/lib/chips/saa/core';
import { resolveAYTuningTable } from '@/lib/chips/ay/schema';
import { NES_DEFAULT_TUNING_TABLE } from '@/lib/chips/nes/schema';
import { SAA_SAM_CLOCK, resolveSaaTuningTable } from '@/lib/chips/saa/schema';
import type { Chip } from '@/lib/chips/types';
import { Project } from '@/lib/models/project';
import { Note, NoteName, Pattern, Song } from '@/lib/models/song';
import { instrumentFromLegacy } from '@/lib/services/instrument/instrument-legacy-migration';
import { renderMixedChipSharedTimelineSlots } from '@/lib/services/file/wav/mixed-chip-shared-timeline-export';

const PUBLIC_DIR = path.join(process.cwd(), 'public');
const ROWS = 4;
const CHIPS: Chip[] = [AY_CHIP, NES_CHIP, SAA_CHIP];

function peakOf(samples: Float32Array): number {
	let peak = 0;
	for (const sample of samples) peak = Math.max(peak, Math.abs(sample));
	return peak;
}

function songFor(chip: Chip, chipFrequency: number, tuningTable: number[]): Song {
	const pattern = new Pattern(0, ROWS, chip.schema);
	pattern.channels[0]!.rows[0]!.note = new Note(NoteName.A, 4);
	pattern.channels[0]!.rows[0]!.instrument = 1;
	const song = new Song(chip.schema);
	song.chipType = chip.type;
	song.chipFrequency = chipFrequency;
	song.interruptFrequency = 50;
	song.tuningTable = tuningTable;
	song.patterns = [pattern];
	return song;
}

function createMixedProject(): Project {
	const songs = [
		songFor(AY_CHIP, 1773400, resolveAYTuningTable(2, 1773400, 440)),
		songFor(NES_CHIP, 1_789_773, NES_DEFAULT_TUNING_TABLE),
		songFor(SAA_CHIP, SAA_SAM_CLOCK, resolveSaaTuningTable(SAA_SAM_CLOCK, 440))
	];
	const instruments = [
		instrumentFromLegacy('01', 'AY', 'ay', {
			rows: [{ tone: true, noise: false, envelope: false, volume: 15 }],
			loop: 0
		}),
		instrumentFromLegacy('01', 'NES', 'nes', { rows: [{ pulseWidth: 2, volumeOrRate: 15 }] }),
		instrumentFromLegacy('01', 'SAA', 'saa', {
			macros: {
				left: { values: [15], loop: 0 },
				right: { values: [15], loop: 0 },
				tone: { values: [true], loop: 0 }
			}
		})
	];
	return new Project('Mixed export', '', songs, 0, [0], [], {}, instruments, 1);
}

describe('mixed chip shared timeline render', () => {
	it('renders every chip through its own renderer lane', async () => {
		const project = createMixedProject();
		const parts = await renderMixedChipSharedTimelineSlots(
			project,
			CHIPS.map((chip, songIndex) => ({ songIndex, audioSlotKind: chip.audioSlotKind })),
			(chipType) => CHIPS.find((chip) => chip.type === chipType) ?? null,
			{ loopCount: 1 },
			new FileSystemResourceLoader(PUBLIC_DIR)
		);

		expect(parts.map((part) => part.songIndex)).toEqual([0, 1, 2]);
		const length = parts[0]!.channels[0]!.length;
		expect(length).toBeGreaterThan(0);
		for (const part of parts) {
			expect(part.channels[0]!.length).toBe(length);
			expect(peakOf(part.channels[0]!)).toBeGreaterThan(0.01);
		}
	});
});
