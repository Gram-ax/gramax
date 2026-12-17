import { getBrowserLocalStorage } from "@core/utils/getBrowserLocalStorage";
import CatalogFetchTimersService from "@core-ui/ContextServices/CatalogFetchTimers";
import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

export enum HintId {
	SyncIncomingChanges = "sync-incoming-changes",
}

type HintsState = {
	dismissed: HintId[];
	closed: HintId[];
	requested: HintId[];
	request: (id: HintId) => void;
	withdraw: (id: HintId) => void;
	dismiss: (id: HintId, forever: boolean) => void;
};

const STORAGE_KEY = "hints";

const without = (ids: HintId[], id: HintId) => ids.filter((other) => other !== id);

export const useHintsStore = create<HintsState>()(
	persist(
		(set) => ({
			dismissed: [],
			closed: [],
			requested: [],
			request: (id) =>
				set((state) => (state.requested.includes(id) ? state : { requested: [...state.requested, id] })),
			withdraw: (id) =>
				set((state) => (state.requested.includes(id) ? { requested: without(state.requested, id) } : state)),
			dismiss: (id, forever) =>
				set((state) => ({
					requested: without(state.requested, id),
					closed: [...state.closed, id],
					dismissed: forever ? [...state.dismissed, id] : state.dismissed,
				})),
		}),
		{
			name: STORAGE_KEY,
			version: 1,
			storage: createJSONStorage(() => localStorage),
			partialize: (state) => ({ dismissed: state.dismissed }),
		},
	),
);

export const seedHintsForExistingUsers = () => {
	const storage = getBrowserLocalStorage();
	if (!storage || storage.getItem(STORAGE_KEY) !== null) return;
	const fetchedCatalogsBefore = CatalogFetchTimersService.hasTimers();
	// persist does not save the hydrated state, so write the key now: otherwise a new user is judged again on the next launch
	useHintsStore.setState({ dismissed: fetchedCatalogsBefore ? [HintId.SyncIncomingChanges] : [] });
};

if (typeof window !== "undefined") seedHintsForExistingUsers();
