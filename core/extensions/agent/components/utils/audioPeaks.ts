export const VOICE_PEAK_COUNT = 160;

const LEVEL_GAIN = 4;
const PEAK_PRECISION = 100;

export const readLevel = (analyser: AnalyserNode, samples: Uint8Array<ArrayBuffer>): number => {
	analyser.getByteTimeDomainData(samples);
	let sum = 0;
	for (const sample of samples) {
		const amplitude = (sample - 128) / 128;
		sum += amplitude * amplitude;
	}
	return Math.min(1, Math.sqrt(sum / samples.length) * LEVEL_GAIN);
};

export const resamplePeaks = (samples: ArrayLike<number>, count: number): number[] =>
	Array.from({ length: count }, (_, bar) => {
		const from = Math.floor((bar * samples.length) / count);
		const to = Math.min(samples.length, Math.max(from + 1, Math.floor(((bar + 1) * samples.length) / count)));
		let peak = 0;
		for (let index = from; index < to; index++) peak = Math.max(peak, Math.abs(samples[index]));
		return peak;
	});

export const toPeaks = (samples: ArrayLike<number>, barCount: number): number[] => {
	const peaks = resamplePeaks(samples, barCount);
	const max = Math.max(...peaks);
	return peaks.map((peak) => (max ? Math.round((peak / max) * PEAK_PRECISION) / PEAK_PRECISION : 0));
};
