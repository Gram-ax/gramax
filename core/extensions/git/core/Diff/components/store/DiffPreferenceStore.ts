import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

interface DiffPreferenceState {
	preferredDiffEnabled: boolean;
	markdownMode: boolean;
	liveDiffEnabled: boolean;
	liveOldScope: string | undefined;
	liveCatalogName: string | undefined;
	setPreferredDiffEnabled: (enabled: boolean) => void;
	setMarkdownMode: (enabled: boolean) => void;
	setLiveDiffState: (enabled: boolean, oldScope?: string, catalogName?: string) => void;
}

const isReload = () => {
	if (typeof performance === "undefined") return false;
	const nav = performance.getEntriesByType?.("navigation")?.[0] as PerformanceNavigationTiming | undefined;
	return nav?.type === "reload";
};

export const useDiffPreferenceStore = create<DiffPreferenceState>()(
	persist(
		(set) => ({
			preferredDiffEnabled: true,
			markdownMode: false,
			liveDiffEnabled: false,
			liveOldScope: undefined,
			liveCatalogName: undefined,
			setPreferredDiffEnabled: (preferredDiffEnabled) => set({ preferredDiffEnabled }),
			setMarkdownMode: (markdownMode) => set({ markdownMode }),
			setLiveDiffState: (liveDiffEnabled, liveOldScope, liveCatalogName) =>
				set({ liveDiffEnabled, liveOldScope, liveCatalogName }),
		}),
		{
			name: "diff-display-enabled",
			storage: createJSONStorage(() => sessionStorage),
			onRehydrateStorage: () => (state) => {
				if (state && !isReload()) state.setLiveDiffState(false, undefined);
			},
		},
	),
);

export const getPreferredDiffEnabled = () => useDiffPreferenceStore.getState().preferredDiffEnabled;
export const setPreferredDiffEnabled = (enabled: boolean) =>
	useDiffPreferenceStore.getState().setPreferredDiffEnabled(enabled);

export const useStoredMarkdownMode = () => useDiffPreferenceStore((state) => state.markdownMode);
export const getStoredMarkdownMode = () => useDiffPreferenceStore.getState().markdownMode;
export const setStoredMarkdownMode = (enabled: boolean) => useDiffPreferenceStore.getState().setMarkdownMode(enabled);

export const getLiveDiffState = () => {
	const { liveDiffEnabled, liveOldScope, liveCatalogName } = useDiffPreferenceStore.getState();
	return { liveDiffEnabled, liveOldScope, liveCatalogName };
};
export const setLiveDiffState = (enabled: boolean, oldScope?: string, catalogName?: string) =>
	useDiffPreferenceStore.getState().setLiveDiffState(enabled, oldScope, catalogName);
