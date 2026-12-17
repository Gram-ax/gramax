import Path from "@core/FileProvider/Path/Path";

const MARK_TTL_MS = 10_000;

const pendingMap = new Map<string, ReturnType<typeof setTimeout>>();

const markWithTtl = (absPath: string, ttlMs: number): void => {
	clearTimeout(pendingMap.get(absPath));
	const timer = setTimeout(() => pendingMap.delete(absPath), ttlMs);
	// It only forgets the mark, so a short-lived process such as the CLI must not wait 10 s for it to exit.
	timer.unref?.();
	pendingMap.set(absPath, timer);
};

export const PendingSelfWrites = {
	mark(absPath: string): void {
		markWithTtl(absPath, MARK_TTL_MS);
	},
	markWithTtl,
	covers(absPath: string): boolean {
		for (let path = new Path(absPath); path.value; path = path.parentDirectoryPath) {
			if (pendingMap.has(path.value)) return true;
		}
		return false;
	},
	clearAll(): void {
		for (const timer of pendingMap.values()) clearTimeout(timer);
		pendingMap.clear();
	},
};
