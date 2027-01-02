/** @typedef {{ key: boolean, keyId: number }} YmfmKeySource */

export class YmfmKeyTracker {
	/** @param {number} voiceCount */
	constructor(voiceCount) {
		this.playingIds = new Float64Array(voiceCount);
		this.keyed = new Uint8Array(voiceCount);
		this.released = new Uint8Array(voiceCount);
	}

	reset() {
		this.playingIds.fill(0);
		this.keyed.fill(0);
		this.released.fill(0);
	}

	clocked() {
		this.released.fill(0);
	}

	/**
	 * @param {number} voice
	 * @param {YmfmKeySource} source
	 * @returns {boolean}
	 */
	update(voice, source) {
		if (!source.key) {
			if (this.keyed[voice]) this.released[voice] = 1;
			this.keyed[voice] = 0;
			return false;
		}
		if (this.playingIds[voice] === source.keyId && this.keyed[voice]) return false;
		if (this.keyed[voice]) {
			this.keyed[voice] = 0;
			this.released[voice] = 1;
		}
		if (this.released[voice]) return true;
		this.keyed[voice] = 1;
		this.playingIds[voice] = source.keyId;
		return false;
	}

	/**
	 * @param {number} voice
	 * @param {YmfmKeySource} source
	 */
	holdsReleasedNote(voice, source) {
		return !source.key && source.keyId !== this.playingIds[voice];
	}

	/** @param {number} voice */
	hasPlayed(voice) {
		return this.playingIds[voice] !== 0;
	}

	/** @param {number} firstVoice */
	releaseFrom(firstVoice) {
		const wasKeyed = [this.keyed, this.released].some((voices) =>
			voices.subarray(firstVoice).includes(1)
		);
		this.keyed.fill(0, firstVoice);
		this.playingIds.fill(0, firstVoice);
		this.released.fill(wasKeyed ? 1 : 0, firstVoice);
	}
}
