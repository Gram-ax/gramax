export interface TrackBox {
	left: number;
	width: number;
}

type BufferedRanges = Pick<TimeRanges, "length" | "start" | "end">;

const HOUR_S = 3600;
// After a seek the playhead can sit a hair before the start of the range it landed in.
const RANGE_SLACK_S = 0.5;

const pad = (value: number) => String(value).padStart(2, "0");

export const formatVideoTime = (seconds: number, total: number = seconds): string => {
	const whole = Number.isFinite(seconds) && seconds > 0 ? Math.floor(seconds) : 0;
	const minutes = Math.floor(whole / 60);
	if (total >= HOUR_S) return `${Math.floor(whole / HOUR_S)}:${pad(minutes % 60)}:${pad(whole % 60)}`;
	return `${minutes}:${pad(whole % 60)}`;
};

export const clampTime = (time: number, duration: number): number =>
	Math.max(0, Number.isFinite(duration) ? Math.min(time, duration) : time);

export const seekBy = (current: number, by: number, duration: number): number => clampTime(current + by, duration);

export const timeAtPointer = (clientX: number, track: TrackBox, duration: number): number => {
	if (track.width <= 0 || !Number.isFinite(duration)) return 0;
	const ratio = Math.min(Math.max((clientX - track.left) / track.width, 0), 1);
	return ratio * duration;
};

export const bufferedEnd = (ranges: BufferedRanges, time: number): number => {
	for (let index = 0; index < ranges.length; index++) {
		if (ranges.start(index) <= time + RANGE_SLACK_S && time <= ranges.end(index)) return ranges.end(index);
	}
	return time;
};
