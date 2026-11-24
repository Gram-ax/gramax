import type { TocItem } from "@ext/navigation/article/logic/createTocItems";
import { create } from "zustand";

interface ArticleTocState {
	items: TocItem[] | null;
	setItems: (items: TocItem[] | null) => void;
}

export const useArticleTocStore = create<ArticleTocState>()((set) => ({
	items: null,
	setItems: (items) => set({ items }),
}));
