import type { ChipProcessor } from '../../chips/base/processor';
import { projectStore } from '../../stores/project.svelte';
import { itemsForSong } from '../../utils/song-bank';
import { filterInstrumentsForChip } from '../instrument/instrument-filter';

export function sendSoundSetup(processor: ChipProcessor, songIndex: number): void {
	processor.sendInitTables(itemsForSong(projectStore.tables, songIndex));
	projectStore.songs[songIndex]?.setups.forEach(({ tuningTable }, index) => {
		const slot = processor.slots[index]!.processor;
		slot.sendInitTuningTable(tuningTable);
		slot.sendInitInstruments(
			filterInstrumentsForChip(projectStore.instruments, slot.chip.type, songIndex)
		);
	});
}
