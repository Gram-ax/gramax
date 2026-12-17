import { useEffect } from "react";
import { create } from "zustand";

interface OpenConflictState {
	openAt: number | null;
}

const useOpenConflictStore = create<OpenConflictState>(() => ({ openAt: null }));

/** Panels of the article as a whole, opened by these keys: no position in the document is theirs. */
export const ARTICLE_PANELS = { placement: -1, settings: -2, properties: -3 } as const;

const mounted = new Map<number, number>();

export const useIsConflictOpen = (pos: number) => useOpenConflictStore((state) => state.openAt === pos);

export const openConflictAt = (pos: number) => useOpenConflictStore.setState({ openAt: pos });

export const closeConflictAt = (pos: number) => {
	if (useOpenConflictStore.getState().openAt === pos) useOpenConflictStore.setState({ openAt: null });
};

/**
 * Closes the panel once its line is gone for good. A decision the server writes reloads the article and
 * mounts the line again at the same place; closing on that unmount shut the panel under the reader.
 */
export const useCloseWhenLineLeaves = (pos: number) => {
	useEffect(() => {
		mounted.set(pos, (mounted.get(pos) ?? 0) + 1);
		return () => {
			mounted.set(pos, (mounted.get(pos) ?? 1) - 1);
			requestAnimationFrame(() => {
				if (mounted.get(pos)) return;
				mounted.delete(pos);
				closeConflictAt(pos);
			});
		};
	}, [pos]);
};

/** A panel opened by its key: by its own stripe, or by the toolbar's arrows. */
export const usePanelOpen = (key: number) => {
	const open = useIsConflictOpen(key);
	useCloseWhenLineLeaves(key);
	return { open, setOpen: (next: boolean) => (next ? openConflictAt(key) : closeConflictAt(key)) };
};
