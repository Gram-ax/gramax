import ArticleUpdaterService from "@components/Article/ArticleUpdater/ArticleUpdaterService";
import { useRouter } from "@core/Api/useRouter";
import { useDeferApi } from "@core-ui/hooks/useApi";
import { useGetApiUrlCreator } from "@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider";
import { useArticlePropsStore } from "@core-ui/stores/ArticlePropsStore/ArticlePropsStore.provider";
import { useCatalogPropsStore } from "@core-ui/stores/CatalogPropsStore/CatalogPropsStore.provider";
import DateUtils from "@core-ui/utils/dateUtils";
import { refreshPage } from "@core-ui/utils/initGlobalFuncs";
import BranchUpdaterService from "@ext/git/actions/Branch/BranchUpdaterService/logic/BranchUpdaterService";
import OnBranchUpdateCaller from "@ext/git/actions/Branch/BranchUpdaterService/model/OnBranchUpdateCaller";
import getCatalogNameWithoutCommitOid from "@ext/git/actions/Revisions/logic/utils/getCatalogNameWithoutCommitOid";
import restorePending from "@ext/git/core/RestoreFromRevision/restorePending";
import type { RestoreItem } from "@ext/git/core/RestoreFromRevision/restoreState";
import { useCallback } from "react";

/** Returns rows of a commit card as they were before the commit, then shows the returned article. */
export const useRestoreFromRevision = (commit: string, commitDate?: number) => {
	const getApiUrlCreator = useGetApiUrlCreator();
	const router = useRouter();
	const catalogName = useCatalogPropsStore((state) => state.data?.name);
	const shownArticlePath = useArticlePropsStore((state) => state.data?.ref?.path);
	const { call: callRestore } = useDeferApi<string>({
		url: (api) => api.getVersionControlRestoreUrl(),
		parse: "text",
	});

	return useCallback(
		async (items: RestoreItem[]) => {
			const apiUrlCreator = getApiUrlCreator();
			const pathname = await callRestore({ opts: { body: JSON.stringify({ commit, items }) } });
			// A refused return has been shown to the user already.
			if (pathname === undefined) return;
			const liveCatalogName = getCatalogNameWithoutCommitOid(catalogName ?? "");
			// The offered publish message says the articles were returned, and from which change.
			restorePending.mark(
				liveCatalogName,
				items.map((item) => item.old),
				commitDate ? DateUtils.formatDate(new Date(commitDate).toISOString(), { dateStyle: "short" }) : "",
			);

			// A move to the address already open does not read the article again: the live one on screen is read in place.
			const isShownLive =
				catalogName === liveCatalogName &&
				items.some((item) => shownArticlePath === `${liveCatalogName}/${item.old}`);
			if (isShownLive && router.query?.diff === "1")
				router.pushQuery({ ...router.query, diff: undefined, oldScope: undefined, scope: undefined });

			// The returned article opens live, off a revision address and out of the comparison.
			if (pathname && !isShownLive)
				void router.pushPath(pathname, { diff: undefined, scope: undefined, oldScope: undefined });
			else {
				await ArticleUpdaterService.update(apiUrlCreator);
				refreshPage();
			}
			void BranchUpdaterService.updateBranch(apiUrlCreator, OnBranchUpdateCaller.DiscardNoReset);
		},
		[callRestore, catalogName, shownArticlePath, commit, commitDate, router, getApiUrlCreator],
	);
};
