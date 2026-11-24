const repositories = new Map<string, Promise<unknown>>();

// Web Locks span tabs and desktop windows; the fallback coordinates instances in one server process.
export const withRepositoryLock = <T>(absolutePath: string, run: () => Promise<T>): Promise<T> => {
	const locks = typeof navigator === "undefined" ? undefined : navigator.locks;
	if (locks?.request) return locks.request(`gramax-repository:${absolutePath}`, { mode: "exclusive" }, run);

	const previous = repositories.get(absolutePath) ?? Promise.resolve();
	const result = previous.then(run, run);
	const tail = result.catch(() => undefined);
	repositories.set(absolutePath, tail);
	void tail.then(() => repositories.get(absolutePath) === tail && repositories.delete(absolutePath));
	return result;
};
