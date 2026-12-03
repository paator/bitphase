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

export interface ChannelHeaderRouteProvider {
	routes(context: ChannelHeaderRouteContext): ChannelHeaderRoute[];
	instrumentDependencyKey(instruments: readonly Instrument[]): string;
}
