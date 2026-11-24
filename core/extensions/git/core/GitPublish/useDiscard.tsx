import ArticleUpdaterService from "@components/Article/ArticleUpdater/ArticleUpdaterService";
import { useRouter } from "@core/Api/useRouter";
import type { DiscardUndo } from "@core/Resource/discardIntoTrash";
import type ApiUrlCreator from "@core-ui/ApiServices/ApiUrlCreator";
import FetchService from "@core-ui/ApiServices/FetchService";
import MimeTypes from "@core-ui/ApiServices/Types/MimeTypes";
import GitIndexService from "@core-ui/ContextServices/GitIndexService";
import { useGetApiUrlCreator } from "@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider";
import { useArticlePropsStore } from "@core-ui/stores/ArticlePropsStore/ArticlePropsStore.provider";
import { useCatalogPropsStore } from "@core-ui/stores/CatalogPropsStore/CatalogPropsStore.provider";
import BranchUpdaterService from "@ext/git/actions/Branch/BranchUpdaterService/logic/BranchUpdaterService";
import OnBranchUpdateCaller from "@ext/git/actions/Branch/BranchUpdaterService/model/OnBranchUpdateCaller";
import getCatalogNameWithoutCommitOid from "@ext/git/actions/Revisions/logic/utils/getCatalogNameWithoutCommitOid";
import restorePending from "@ext/git/core/RestoreFromRevision/restorePending";
import t from "@ext/localization/locale/translate";
import { FileStatus } from "@ext/Watchers/model/FileStatus";
import { toast } from "@ui-kit/Toast";
import { useCallback } from "react";

export type UseDiscard = {
	discard: (path: string[], reset: boolean) => Promise<void>;
};

const UNDO_TOAST_DURATION = 10_000;

const refreshAfterDiscard = async (apiUrlCreator: ApiUrlCreator, caller: OnBranchUpdateCaller) => {
	await ArticleUpdaterService.update(apiUrlCreator);
	refreshPage();
	void BranchUpdaterService.updateBranch(apiUrlCreator, caller);
};

const offerUndo = (apiUrlCreator: ApiUrlCreator, undo: DiscardUndo, back: () => void) => {
	if (!undo.trashIds.length && !undo.restored.length && !undo.videos.length) return;
	toast(t("git.discard.done"), {
		status: "success",
		icon: "undo-2",
		duration: UNDO_TOAST_DURATION,
		primaryAction: {
			title: t("git.discard.undo"),
			onClick: async () => {
				const res = await FetchService.fetch(
					apiUrlCreator.getUndoDiscardUrl(),
					JSON.stringify(undo),
					MimeTypes.json,
				);
				if (!res.ok) return;
				back();
				await refreshAfterDiscard(apiUrlCreator, OnBranchUpdateCaller.DiscardNoReset);
			},
		},
	});
};

export const useDiscard = (onDiscard?: () => void): UseDiscard => {
	const getApiUrlCreator = useGetApiUrlCreator();
	const router = useRouter();
	const index = GitIndexService.getStatus();
	const catalogName = useCatalogPropsStore((state) => state.data?.name);
	const articlePath = useArticlePropsStore((state) => state.data?.ref?.path);

	// Only a new article disappears: a restored deleted one is back and stays open.
	const getVanishingArticlePath = useCallback(
		(paths: string[]) => {
			if (!catalogName || !articlePath?.startsWith(`${catalogName}/`)) return null;
			const repoPath = articlePath.slice(catalogName.length + 1);
			if (!paths.includes(repoPath)) return null;
			return index.get(articlePath) === FileStatus.new ? articlePath : null;
		},
		[catalogName, articlePath, index],
	);

	// A deleted article is read from the old revision (`<catalog>:<scope>/…`); once restored it has a file again.
	const isRestoringShownArticle = useCallback(
		(paths: string[]) => {
			const [catalogPart, ...rest] = articlePath?.split("/") ?? [];
			return !!catalogPart?.includes(":") && paths.includes(rest.join("/"));
		},
		[articlePath],
	);

	const discard = useCallback(
		async (paths: string[], reset: boolean) => {
			const apiUrlCreator = getApiUrlCreator();
			const vanishingArticlePath = getVanishingArticlePath(paths);
			const restoringShownArticle = isRestoringShownArticle(paths);
			const endpoint = apiUrlCreator.getVersionControlDiscardUrl(vanishingArticlePath);
			const res = await FetchService.fetch<{ redirectPath: string; undo: DiscardUndo }>(
				endpoint,
				JSON.stringify(paths),
				MimeTypes.json,
			);
			if (!res.ok) return;
			restorePending.clear(getCatalogNameWithoutCommitOid(catalogName ?? ""), paths);
			const { redirectPath, undo } = await res.json();
			const leftArticle = !!(vanishingArticlePath && redirectPath);
			const discardedFrom = router.path;
			if (leftArticle) void router.pushPath(redirectPath);
			else if (restoringShownArticle)
				void router.pushPath(router.path, { diff: "1", oldScope: "HEAD", scope: undefined });
			else {
				await ArticleUpdaterService.update(apiUrlCreator);
				refreshPage();
			}
			onDiscard?.();

			void BranchUpdaterService.updateBranch(
				apiUrlCreator,
				reset ? OnBranchUpdateCaller.MergeRequest : OnBranchUpdateCaller.DiscardNoReset,
			);
			offerUndo(apiUrlCreator, undo, () => leftArticle && void router.pushPath(discardedFrom));
		},
		[catalogName, onDiscard, getVanishingArticlePath, isRestoringShownArticle, router, getApiUrlCreator],
	);

	return {
		discard,
	};
};
