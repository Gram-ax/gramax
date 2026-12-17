import type ApiUrlCreator from "@core-ui/ApiServices/ApiUrlCreator";
import FetchService from "@core-ui/ApiServices/FetchService";
import { refreshPage } from "@core-ui/utils/initGlobalFuncs";
import type { RefreshAvailableCatalogsResult } from "@ext/enterprise/types/AvailableCatalog";
import { create } from "zustand";
import { addEvent, Level } from "../../../extensions/loggers/opentelemetry";

export type AvailableCatalogsStatus = "idle" | "loading" | "ok" | "error";

interface LoadOptions {
	refreshPage?: boolean;
	background?: boolean;
	contextKey?: string;
}

interface AvailableCatalogsStore {
	status: AvailableCatalogsStatus;
	isRequestPending: boolean;
	contextKey: string | undefined;
	/**
	 * `useApiUrlCreator()` is a React context read: take it during render and pass it in, it fails here. Resolves
	 * whether the page's catalog data may have changed; a caller that refreshes it itself passes `refreshPage: false`.
	 */
	load: (apiUrlCreator: ApiUrlCreator, options?: LoadOptions) => Promise<boolean>;
}

export const refreshAvailableCatalogs = async (
	apiUrlCreator: ApiUrlCreator,
): Promise<RefreshAvailableCatalogsResult> => {
	try {
		const res = await FetchService.fetch<RefreshAvailableCatalogsResult>(
			apiUrlCreator.refreshAvailableCatalogs(),
			undefined,
			undefined,
			undefined,
			false,
		);
		return res.ok ? await res.json() : { status: "error" as const, changed: false };
	} catch (error) {
		addEvent("failed to refresh available catalogs", Level.Important, {
			error: error instanceof Error ? error.message : String(error),
		});
		return { status: "error", changed: false };
	}
};

// A load asked for while one runs may come from a change GES made after that one started.
let queuedLoad: { apiUrlCreator: ApiUrlCreator; options: LoadOptions | undefined } | undefined;

export const useAvailableCatalogsStore = create<AvailableCatalogsStore>((set, get) => ({
	status: "idle",
	isRequestPending: false,
	contextKey: undefined,
	load: async (apiUrlCreator, options) => {
		const contextChanged = get().contextKey !== options?.contextKey;
		const showLoading = contextChanged || !options?.background || get().status === "idle";
		set({ contextKey: options?.contextKey, status: showLoading ? "loading" : get().status });
		if (get().isRequestPending) {
			queuedLoad = { apiUrlCreator, options };
			return false;
		}
		set({ isRequestPending: true });
		const shouldRefreshPage = options?.refreshPage !== false;
		let changed = false;
		let pendingPageRefresh = false;
		let request = { apiUrlCreator, options };
		try {
			do {
				queuedLoad = undefined;
				const result = await refreshAvailableCatalogs(request.apiUrlCreator);
				const isCurrentContext = get().contextKey === request.options?.contextKey;
				const pageDataChanged = result.changed || !isCurrentContext;
				changed ||= pageDataChanged;
				pendingPageRefresh ||= pageDataChanged;
				if (isCurrentContext) {
					if (!queuedLoad) set({ status: result.status });
					if (pendingPageRefresh && shouldRefreshPage) {
						pendingPageRefresh = false;
						await refreshPage();
					}
				}
				if (queuedLoad) request = queuedLoad;
			} while (queuedLoad);
		} finally {
			set({ isRequestPending: false });
		}
		return get().contextKey === request.options?.contextKey && changed;
	},
}));
