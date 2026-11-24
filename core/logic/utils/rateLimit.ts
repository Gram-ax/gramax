const WINDOW_MS = 60_000;
const MAX_TRACKED_KEYS = 10_000;

type RateWindow = { startedAt: number; count: number };

export const createRateLimiter = (limitPerWindow: number) => {
	const windows = new Map<string, RateWindow>();

	const makeRoom = (now: number) => {
		for (const [key, window] of windows) {
			if (now - window.startedAt >= WINDOW_MS) windows.delete(key);
		}
		if (windows.size >= MAX_TRACKED_KEYS) windows.delete(windows.keys().next().value);
	};

	return (key: string, now = Date.now()): boolean => {
		const current = windows.get(key);
		if (!current || now - current.startedAt >= WINDOW_MS) {
			windows.delete(key);
			if (windows.size >= MAX_TRACKED_KEYS) makeRoom(now);
			windows.set(key, { startedAt: now, count: 1 });
			return true;
		}
		current.count += 1;
		return current.count <= limitPerWindow;
	};
};
