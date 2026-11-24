import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

export const tabsBlockKey = (articlePath: string, blockIdx: number): string => `${articlePath}#${blockIdx}`;

interface ArticleTabsState {
	active: Record<string, number>;
	setActive: (key: string, idx: number) => void;
	blocksVersion: number;
	bumpBlocksVersion: () => void;
}

export const useArticleTabsStore = create<ArticleTabsState>()(
	persist(
		(set) => ({
			active: {},
			setActive: (key, idx) => set((state) => ({ active: { ...state.active, [key]: idx } })),
			blocksVersion: 0,
			bumpBlocksVersion: () => set((state) => ({ blocksVersion: state.blocksVersion + 1 })),
		}),
		{
			name: "gx-article-tabs",
			version: 1,
			storage: createJSONStorage(() => localStorage),
			partialize: ({ active }) => ({ active }),
		},
	),
);
