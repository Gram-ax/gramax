/** Tabs and desktop windows each run the feature over one folder: `navigator.locks` spans them; a server is alone. */
export const withFolderLock = async <T>(workspacePath: string, run: () => Promise<T>): Promise<T> => {
	const locks = typeof navigator === "undefined" ? undefined : navigator.locks;
	if (!locks?.request) return await run();
	return await locks.request(`gramax-workspace-tools:${workspacePath}`, { mode: "exclusive" }, run);
};
