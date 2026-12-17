const SEQUENTIAL_MIN = 5;
const SEQUENTIAL_MAX = 55;

export const sequentialMix = (value: number, min: number, max: number): number => {
	const span = max - min;
	const position = span > 0 ? Math.min(1, Math.max(0, (value - min) / span)) : 0;
	return Math.round(SEQUENTIAL_MIN + position * (SEQUENTIAL_MAX - SEQUENTIAL_MIN));
};
