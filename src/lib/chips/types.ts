import type { Instrument } from '../models/song';
import type { ChipProcessor } from './base/processor';
import type { ChipSchema } from './base/schema';
import type { PatternConverter } from './base/adapter';
import type { PatternFormatter } from './base/formatter-interface';
import type { ChipRenderer, ChipRendererBinding } from './base/renderer';
import type { ResourceLoader } from './base/resource-loader';
import type { Component } from 'svelte';
import type { ChipPlaybackDebugSpec } from './base/playback-debug';

export type ChipViewModule = { default: Component<any> };
import type { PianoEffectGesture } from './base/piano-effect-gesture';
import type { ChipInstrumentSpec } from './base/instrument-spec';
import type { ChannelHeaderRouteProvider } from './base/header-route';
import type { AutoEnvelopeStrategy } from './base/auto-envelope';
import type { ChipEditorHints } from './base/editor-hints';

import type { GenericPattern } from '../models/song/generic';
import type { EffectLike } from '../utils/type-guards';

export interface ChipNewSongOption {
	label: string;
	examples: string;
}

export interface ChipPart {
	role: string;
	chip: Chip;
}

export interface LinkedSetting {
	key: string;
	from: string;
	to: string;
	convert?: (value: number) => number;
	mutual?: boolean;
}

export interface Chip {
	type: string;
	name: string;
	shortName?: string;
	newSong?: ChipNewSongOption;
	parts?: readonly ChipPart[];
	linkedSettings?: readonly LinkedSetting[];
	wasmUrl: string;
	audioSlotKind: string;
	processorMap: (chip: Chip) => ChipProcessor;
	schema: ChipSchema;
	createConverter: (virtualChannelMap?: Record<number, number>) => PatternConverter;
	createFormatter: () => PatternFormatter;
	createRenderer: (loader?: ResourceLoader, binding?: ChipRendererBinding) => ChipRenderer;
	loadInstrumentEditor?: () => Promise<ChipViewModule>;
	loadPreviewRow?: () => Promise<ChipViewModule>;
	loadEffectReference?: () => Promise<ChipViewModule>;
	releaseTailMs?: (instrument: Instrument) => number;
	playbackDebug?: ChipPlaybackDebugSpec;
	instrument: ChipInstrumentSpec;
	hints: ChipEditorHints;
	pianoEffectGesture?: (effect: EffectLike) => PianoEffectGesture | null;
	transposeAdditionalPitch?: (
		generic: GenericPattern,
		semitones: number,
		tuningTable: number[]
	) => void;
	headerRoutes?: ChannelHeaderRouteProvider;
	autoEnvelope?: AutoEnvelopeStrategy;
}
