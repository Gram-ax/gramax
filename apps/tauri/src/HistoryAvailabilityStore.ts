import { create } from "zustand";
import { historyBackForwardCanGo } from "./window/commands";

interface HistoryAvailabilityStore {
	canGoBack: boolean;
	canGoForward: boolean;
	refresh: () => Promise<void>;
}

export const useHistoryAvailabilityStore = create<HistoryAvailabilityStore>((set) => {
	let latestRequest = 0;

	return {
		canGoBack: false,
		canGoForward: false,
		refresh: async () => {
			const request = ++latestRequest;
			const [canGoBack, canGoForward] = await historyBackForwardCanGo();
			// Async Tauri commands run on a thread pool and may answer out of order.
			if (request === latestRequest) set({ canGoBack, canGoForward });
		},
	};
});

export const watchHistoryAvailability = () => {
	const refresh = () => void useHistoryAvailabilityStore.getState().refresh();
	window.onNavigate = refresh;
	window.addEventListener("popstate", refresh);
	// wouter patches history.pushState globally and announces every call, including ones made outside the router.
	window.addEventListener("pushState", refresh);
	refresh();
};
