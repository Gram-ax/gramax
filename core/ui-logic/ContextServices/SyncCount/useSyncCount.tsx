import t from "@ext/localization/locale/translate";
import { type CatalogLink, isCloningStatus } from "@ext/navigation/NavigationLinks";
import { useIsRepoOk } from "@ext/storage/logic/utils/useStorage";
import { useCallback, useMemo } from "react";
import GlobalSyncCountService, { type CatalogSyncValue, type CatalogSyncValues } from "./GlobalSyncCount";

export interface UseSyncCountReturn {
	syncCount: CatalogSyncValue | undefined;
	updateSyncCount: (update: (count: CatalogSyncValue | undefined) => CatalogSyncValue | undefined) => void;
	isLoading: boolean;
}

export interface UseGlobalSyncCountResult {
	syncCounts: CatalogSyncValues;
	totalPullCount: number;
	hasAnyChanges: boolean;
	hasAnyErrors: boolean;
	isLoading: boolean;
	fetchSyncCounts: (fetch: boolean) => Promise<void>;
}

export const useSyncCount = (catalog: string | CatalogLink): UseSyncCountReturn => {
	const context = GlobalSyncCountService.context();

	const catalogName = typeof catalog === "string" ? catalog : catalog.name;
	const status = typeof catalog === "object" ? catalog.status : undefined;
	const isCloning = isCloningStatus(status);
	const isBroken = (!useIsRepoOk(null, false) || status === "broken" || status === "clone-failed") && !isCloning;

	const counted = context.syncCounts[catalogName];
	const syncCount = isBroken && counted ? { ...counted, errorMessage: t("git.error.broken.tooltip") } : counted;

	const updateSyncCount = useCallback(
		(update: (count: CatalogSyncValue | undefined) => CatalogSyncValue | undefined) => {
			context.updateSyncCount(catalogName, update);
		},
		[catalogName, context.updateSyncCount],
	);

	return {
		syncCount,
		updateSyncCount,
		isLoading: context.isLoading,
	};
};

export const useGlobalSyncCount = (): UseGlobalSyncCountResult => {
	const context = GlobalSyncCountService.context();

	const { hasAnyChanges, hasAnyErrors } = useMemo(() => {
		const counts = Object.values(context.syncCounts);
		return {
			hasAnyChanges: counts.some((count) => count.hasChanges),
			hasAnyErrors: counts.some((count) => !!count.errorMessage),
		};
	}, [context.syncCounts]);

	return {
		syncCounts: context.syncCounts,
		totalPullCount: context.totalPullCount,
		fetchSyncCounts: context.fetchSyncCounts,
		isLoading: context.isLoading,
		hasAnyChanges,
		hasAnyErrors,
	};
};
