import type { Instrument, Pattern } from '../../models/song';

export interface ChannelHeaderRoute {
	fromIndex: number;
	toIndices: number[];
	label: string;
	tone: 'noise' | 'envelope';
	lane: number;
	arrow: boolean;
}

export interface ChannelHeaderRouteContext {
	patterns: readonly Pattern[];
	patternOrder: readonly number[];
	orderIndex: number;
	row: number;
	virtualChannelMap?: Record<number, number>;
	hardwareLabels?: readonly string[];
	instruments: readonly Instrument[];
}

export interface ChannelHeaderRouteTracker {
	routes(context: ChannelHeaderRouteContext): ChannelHeaderRoute[];
}

export interface ChannelHeaderRouteProvider {
	createTracker(): ChannelHeaderRouteTracker;
	instrumentDependencyKey(instruments: readonly Instrument[]): string;
}
