import { create } from "zustand";

interface ReaderCommentsCount {
	path: string;
	/** The comments still to process: all of them for a reader who does not mark them. */
	count: number;
	/** Every live comment: the row stays while there is any, processed or not. */
	total: number;
}

/** The last count of an article's discussion: the right-panel row and the open discussion panel keep it together. */
interface ReaderCommentsCountStore {
	counted: ReaderCommentsCount | null;
	setCount: (path: string, count: number, total: number) => void;
}

export const useReaderCommentsCountStore = create<ReaderCommentsCountStore>((set) => ({
	counted: null,
	setCount: (path, count, total) => set({ counted: { path, count, total } }),
}));
