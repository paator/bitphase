import type { StreamRecord } from './compress-records';
import { delayBytes, frameBytes, LONGEST_DELAY, type StreamCommand } from './stream-command';
import { createChipEncoders, type StreamEncoder } from './stream-encoders';
import type { Ym2203Frame } from './ym2203-frame';

export interface TsfmStream {
	records: StreamRecord[];
	loopRecord: number;
}

interface FrameCommands {
	frame: number;
	commands: StreamCommand[];
}

function commandsPerFrame(
	encoder: StreamEncoder,
	frames: readonly Ym2203Frame[],
	loopFrame: number | null
): FrameCommands[] {
	return frames.flatMap((source, frame) => {
		const isLoopFrame = frame === loopFrame;
		const commands = isLoopFrame
			? encoder.encodeLoopFrame(source, frames)
			: encoder.encodeFrame(source);
		const isRequired = isLoopFrame || frame % LONGEST_DELAY === 0;
		return commands.length > 0 || isRequired ? [{ frame, commands }] : [];
	});
}

function streamRecords(
	frames: readonly FrameCommands[],
	frameCount: number,
	loopFrame: number | null
): StreamRecord[] {
	let previousDuration = 0;
	return frames.map(({ frame, commands }, index) => {
		const duration = (frames[index + 1]?.frame ?? frameCount) - frame;
		const needsDelay = duration !== previousDuration || frame === loopFrame;
		previousDuration = duration;
		return {
			bytes: [...(needsDelay ? delayBytes(duration) : []), ...frameBytes(commands)],
			duration
		};
	});
}

function encodeStream(
	encoder: StreamEncoder,
	frames: readonly Ym2203Frame[],
	loopFrame: number | null
): TsfmStream {
	const played = commandsPerFrame(encoder, frames, loopFrame);
	return {
		records: streamRecords(played, frames.length, loopFrame),
		loopRecord: played.findIndex(({ frame }) => frame === loopFrame)
	};
}

export function encodeChipStreams(
	frames: readonly Ym2203Frame[],
	loopFrame: number | null
): TsfmStream[] {
	return createChipEncoders().map((encoder) => encodeStream(encoder, frames, loopFrame));
}
