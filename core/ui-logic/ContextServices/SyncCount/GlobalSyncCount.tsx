/** biome-ignore-all lint/complexity/noStaticOnlyClass: it's ok */
import assert from "assert";
import { createContext, type ReactElement, useContext } from "react";
import { useCatalogSyncCounts } from "./useCatalogSyncCounts";

export type CatalogSyncValue = {
	pull: number;
	push: number;
	changed: number;
	hasChanges: boolean;
	errorMessage?: string;
	/** The catalog is kept out of lists, and out of the workspace's own count with them. */
	unlisted?: boolean;
};

export type CatalogSyncValues = {
	[catalogName: string]: CatalogSyncValue;
};

export type GlobalSyncCountContext = {
	syncCounts: CatalogSyncValues;
	totalPullCount: number;
	isLoading: boolean;
	/** Returning the count it was given, or nothing, leaves the counts as they are. */
	updateSyncCount: (
		name: string,
		update: (count: CatalogSyncValue | undefined) => CatalogSyncValue | undefined,
	) => void;
	fetchSyncCounts: (fetch: boolean) => Promise<void>;
};

const GlobalSyncCountContext = createContext<GlobalSyncCountContext | null>(null);

export default class GlobalSyncCountService {
	static Init({ children }: { children: ReactElement }): ReactElement {
		return <GlobalSyncCountService.Provider>{children}</GlobalSyncCountService.Provider>;
	}

	static Provider({ children }: { children: ReactElement }): ReactElement {
		const value = useCatalogSyncCounts();
		return <GlobalSyncCountContext.Provider value={value}>{children}</GlobalSyncCountContext.Provider>;
	}

	static context(): GlobalSyncCountContext {
		const context = useContext(GlobalSyncCountContext);
		assert(context, "GlobalSyncCountService hooks must be used within GlobalSyncCountService.Provider");
		return context;
	}
}
