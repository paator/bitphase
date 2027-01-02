import type { ChipRendererBinding } from '../base/renderer';
import type { ResourceLoader } from '../base/resource-loader';
import { YmfmChipRenderer } from '../ymfm/renderer';
import { OPLL_AUDIO_SLOT_KIND } from './audio-slot-kind';
import { createOpllSharedTimelineExportLane } from './shared-timeline-export-lane';

const DEFAULT_BINDING: ChipRendererBinding = {
	chipType: 'opll',
	audioSlotKind: OPLL_AUDIO_SLOT_KIND
};

export class OPLLChipRenderer extends YmfmChipRenderer {
	constructor(loader?: ResourceLoader, binding: ChipRendererBinding = DEFAULT_BINDING) {
		super(createOpllSharedTimelineExportLane, binding, loader);
	}
}
