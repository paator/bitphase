import { patternHardwareChannelIndex } from '../base/channel-effect-columns';
import { ChipInstrumentSpec } from '../base/instrument-spec';
import { partIndexForChannel, partIndexForGlobals, type ChipSchema } from '../base/schema';
import type { Chip, ChipPart } from '../types';
import { CompositeConverter } from './converter';
import { CompositeChipProcessor } from './processor';
import { recomposeChipSchema } from './schema';

type ChipIdentity = Pick<Chip, 'type' | 'name' | 'shortName' | 'newSong' | 'linkedSettings'>;

function placeChips(schema: ChipSchema, chips: readonly Chip[]) {
	const parts = schema.parts!.map(
		({ role, schema: partSchema }, index): ChipPart => ({
			role,
			chip: { ...chips[index]!, schema: partSchema }
		})
	);
	return {
		schema,
		parts,
		createConverter: (virtualChannelMap?: Record<number, number>) =>
			new CompositeConverter({ schema, parts }, virtualChannelMap),
		createFormatter: parts[partIndexForGlobals(schema)]!.chip.createFormatter
	};
}

export function composeChip(
	identity: ChipIdentity,
	schema: ChipSchema,
	chips: readonly Chip[]
): Chip {
	const [{ wasmUrl, audioSlotKind, createRenderer }] = chips as [Chip];
	return {
		...identity,
		...placeChips(schema, chips),
		wasmUrl,
		audioSlotKind,
		createRenderer,
		processorMap: (chip) => new CompositeChipProcessor(chip),
		instrument: new ChipInstrumentSpec(),
		hints: {}
	};
}

export function withPartChips(chip: Chip, chips: readonly Chip[]): Chip {
	if (chip.parts?.every((part, index) => part.chip === chips[index])) return chip;
	const schema = recomposeChipSchema(
		chip.schema,
		chips.map((part) => part.schema)
	);
	return { ...chip, ...placeChips(schema, chips) };
}

export function chipForChannel(chip: Chip, hardwareChannelIndex: number): Chip {
	return chip.parts?.[partIndexForChannel(chip.schema, hardwareChannelIndex)]?.chip ?? chip;
}

export function chipForGlobals(chip: Chip): Chip {
	return chip.parts?.[partIndexForGlobals(chip.schema)]?.chip ?? chip;
}

export function chipForCell(
	chip: Chip,
	patternChannelIndex: number,
	virtualChannelMap?: Record<number, number>
): Chip {
	if (patternChannelIndex < 0) return chipForGlobals(chip);
	return chipForChannel(
		chip,
		patternHardwareChannelIndex(chip.schema, patternChannelIndex, virtualChannelMap)
	);
}

export function chipParts(chip: Chip): readonly Chip[] {
	return chip.parts?.map((part) => part.chip) ?? [chip];
}
