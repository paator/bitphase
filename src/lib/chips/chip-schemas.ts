import { AY_CHIP_SCHEMA } from './ay/schema';
import type { ChipSchema } from './base/schema';
import { DEFAULT_CHIP_TYPE, type ChipType } from './chip-registration';
import { NES_CHIP_SCHEMA } from './nes/schema';
import { SAA_CHIP_SCHEMA } from './saa/schema';

const CHIP_SCHEMAS = {
	ay: AY_CHIP_SCHEMA,
	nes: NES_CHIP_SCHEMA,
	saa: SAA_CHIP_SCHEMA
} satisfies Record<ChipType, ChipSchema>;

export function schemaForChip(chipType: string | undefined | null): ChipSchema {
	if (chipType && Object.hasOwn(CHIP_SCHEMAS, chipType)) {
		return CHIP_SCHEMAS[chipType as ChipType];
	}
	return CHIP_SCHEMAS[DEFAULT_CHIP_TYPE];
}
