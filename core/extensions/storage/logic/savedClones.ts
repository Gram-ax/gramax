import { MIRROR_CHANNEL } from "@core/Operations/OperationMirror";

// A saved clone is followed on the mirror's channel, so the list is versioned with it: a tab that talks on
// another channel keeps its own list.
const CLONES_IN_PROGRESS_KEY = `${MIRROR_CHANNEL}:clones-in-progress`;

const storage = (): Storage | null =>
	typeof window === "undefined" || typeof window.localStorage === "undefined" ? null : window.localStorage;

const read = (): string[] => JSON.parse(storage()?.getItem(CLONES_IN_PROGRESS_KEY) ?? "[]");

const write = (ids: string[]): void => storage()?.setItem(CLONES_IN_PROGRESS_KEY, JSON.stringify(ids));

/**
 * The folders being cloned, kept in the browser across a reload of the page: a clone that waits for its slot has
 * no folder on disk to find it by.
 */
const savedClones = {
	all: read,
	has: (id: string): boolean => read().includes(id),
	add: (id: string): void => write([...read(), id]),
	remove: (id: string): void => {
		const ids = read();
		if (ids.includes(id)) write(ids.filter((saved) => saved !== id));
	},
};

export default savedClones;
