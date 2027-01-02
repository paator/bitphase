import type { ChipRendererBinding } from '../base/renderer';
import type { ResourceLoader } from '../base/resource-loader';
import { YmfmChipRenderer } from '../ymfm/renderer';
import { OPN_AUDIO_SLOT_KIND } from './audio-slot-kind';
import { createOpnSharedTimelineExportLane } from './shared-timeline-export-lane';

const DEFAULT_BINDING: ChipRendererBinding = {
	chipType: 'opn',
	audioSlotKind: OPN_AUDIO_SLOT_KIND
};

export class OPNChipRenderer extends YmfmChipRenderer {
	constructor(loader?: ResourceLoader, binding: ChipRendererBinding = DEFAULT_BINDING) {
		super(createOpnSharedTimelineExportLane, binding, loader);
	}
}
