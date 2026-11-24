const key = (catalogName: string) => `restore-pending:${catalogName}`;

/** Articles returned from History and not published yet: repo path → the date of the change they were returned from. */
export type RestoredArticles = Record<string, string>;

const read = (catalogName: string): RestoredArticles => {
	try {
		return (catalogName && JSON.parse(localStorage.getItem(key(catalogName)) ?? "{}")) || {};
	} catch {
		return {};
	}
};

const write = (catalogName: string, value: RestoredArticles) => {
	try {
		if (Object.keys(value).length) localStorage.setItem(key(catalogName), JSON.stringify(value));
		else localStorage.removeItem(key(catalogName));
	} catch {
		// A browser that refuses storage costs the "returned" wording of the offered message, nothing else.
	}
};

// Not in the repository: the working tree has no trace of a return, and the mark only words the offered message.
const restorePending = {
	mark: (catalogName: string, paths: string[], date: string) => {
		write(catalogName, { ...read(catalogName), ...Object.fromEntries(paths.map((path) => [path, date])) });
	},

	get: read,

	/** Drops the marks of files that are no longer changed: written back unchanged, reset, checked out over. */
	keepChanged: (catalogName: string, changed: Set<string>) => {
		const marks = read(catalogName);
		const kept = Object.fromEntries(Object.entries(marks).filter(([path]) => changed.has(path)));
		if (Object.keys(kept).length !== Object.keys(marks).length) write(catalogName, kept);
	},

	/** All of the catalog's marks, or only those of `paths` (a discard takes the return back). */
	clear: (catalogName: string, paths?: string[]) => {
		if (!paths) return write(catalogName, {});
		const rest = read(catalogName);
		for (const path of paths) delete rest[path];
		write(catalogName, rest);
	},
};

export default restorePending;
