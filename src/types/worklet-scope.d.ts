declare class AudioWorkletProcessor {
	readonly port: MessagePort;
	constructor();
	process(
		inputs: Float32Array[][],
		outputs: Float32Array[][],
		parameters: Record<string, Float32Array>
	): boolean;
}

declare function registerProcessor(
	name: string,
	processorCtor: new () => AudioWorkletProcessor
): void;

declare const sampleRate: number;
declare const currentTime: number;

interface Window {
	skipWaiting(): Promise<void>;
	clients: { claim(): Promise<void> };
}

interface ExtendableEvent extends Event {
	waitUntil(promise: Promise<unknown>): void;
}

interface FetchEvent extends Event {
	readonly request: Request;
	respondWith(response: Promise<Response> | Response): void;
}
