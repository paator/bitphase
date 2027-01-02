export interface RegisterWrite {
	register: number;
	value: number;
}

export interface Ym2203Frame {
	fmWrites: readonly RegisterWrite[];
	ssgRegisters: readonly number[];
	restartsEnvelope: boolean;
}
