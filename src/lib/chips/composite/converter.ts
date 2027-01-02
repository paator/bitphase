import type { Pattern } from '../../models/song';
import type { GenericPattern } from '../../models/song/generic';
import type { PatternConverter } from '../base/adapter';
import type { Chip } from '../types';
import { joinPartPatterns, partLanes, partPattern, type PartLane } from './part-lanes';

export class CompositeConverter implements PatternConverter {
	private readonly lanes: readonly PartLane[];
	private readonly converters: readonly PatternConverter[];

	constructor(
		private readonly chip: Pick<Chip, 'schema' | 'parts'>,
		virtualChannelMap?: Record<number, number>
	) {
		this.lanes = partLanes(chip.schema, virtualChannelMap);
		this.converters = chip.parts!.map((part) => part.chip.createConverter());
	}

	toGeneric(pattern: Pattern): GenericPattern {
		const parts = this.lanes.map((lane, index) =>
			this.converters[index]!.toGeneric(partPattern(pattern, lane))
		);
		return {
			id: pattern.id,
			length: pattern.length,
			channels: parts.flatMap(({ channels }) => channels),
			patternRows: Array.from({ length: pattern.length }, (_, row) =>
				Object.assign({}, ...parts.map(({ patternRows }) => patternRows[row]))
			)
		};
	}

	fromGeneric(generic: GenericPattern): Pattern {
		const parts = this.lanes.map(({ schema, start, end }, index) =>
			this.converters[index]!.fromGeneric({
				...generic,
				channels: generic.channels.slice(start, end),
				patternRows: schema.globalFields
					? generic.patternRows
					: generic.patternRows.map(() => ({}))
			})
		);
		return joinPartPatterns(parts, this.chip.schema);
	}
}
