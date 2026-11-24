// Fails a finished build in which a chunk of a module worker imports the worker's own entry. WebKit (the desktop app,
// Safari) evaluates the entry a second time then: its message listener is added twice, and every message after that
// chunk loads is handled twice.

const RELATIVE_IMPORT = /(?:\bfrom|\bimport)\s*\(?\s*["']\.\/([^"']+\.m?js)["']/g;
const WORKER_ENTRY = /\.worker[-.]/;

const importsOf = (source: string): string[] => [...source.matchAll(RELATIVE_IMPORT)].map((match) => match[1]);

/** Each worker entry with the chunks it reaches that import it back. */
export const findChunksImportingWorkerEntry = (files: ReadonlyMap<string, string>): Map<string, string[]> => {
	const found = new Map<string, string[]>();
	for (const [entry, source] of files) {
		if (!WORKER_ENTRY.test(entry)) continue;
		const reached = new Set<string>();
		const queue = importsOf(source);
		for (let chunk = queue.shift(); chunk !== undefined; chunk = queue.shift()) {
			if (chunk === entry || reached.has(chunk)) continue;
			reached.add(chunk);
			queue.push(...importsOf(files.get(chunk) ?? ""));
		}
		const back = [...reached].filter((chunk) => importsOf(files.get(chunk) ?? "").includes(entry));
		if (back.length) found.set(entry, back);
	}
	return found;
};
