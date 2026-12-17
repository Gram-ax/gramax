import { useRouter } from "@core/Api/useRouter";
import Path from "@core/FileProvider/Path/Path";
import { useGetApiUrlCreator } from "@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider";
import { useArticlePropsStore } from "@core-ui/stores/ArticlePropsStore/ArticlePropsStore.provider";
import { useCatalogPropsStore } from "@core-ui/stores/CatalogPropsStore/CatalogPropsStore.provider";
import { useDiffStore } from "@core-ui/stores/DiffStore/DiffStore.provider";
import { extractCatalogName } from "@core-ui/utils/extractCatalogName";
import { useIsRevision } from "@ext/git/actions/Revisions/logic/hooks/useIsRevision";
import { setLiveDiffState, setPreferredDiffEnabled } from "@ext/git/core/Diff/components/store/DiffPreferenceStore";
import { setDiffEnabled } from "@ext/git/core/Diff/components/store/DiffViewModeStore";
import { useDiffMode } from "@ext/git/core/Diff/logic/hooks/useDiffMode";
import { disableLiveDiff, enableLiveDiff, useLiveDiffAttached } from "@ext/git/core/Diff/logic/live/liveDiffStore";
import { useCallback } from "react";

export const useDiffSwitch = () => {
	const router = useRouter();
	const isRevision = useIsRevision();
	const diffEnabled = useDiffStore((state) => !!state?.diff);
	const attached = useLiveDiffAttached();
	const catalogName = useCatalogPropsStore((state) => state.data?.name);
	const articlePath = useArticlePropsStore((state) => state.data?.ref?.path);
	const getApiUrlCreator = useGetApiUrlCreator();

	const { isMarkdown } = useDiffMode();

	const view = isMarkdown ? "markdown" : "wysiwyg";
	const live = attached && !!catalogName && !!articlePath;

	const enable = useCallback(() => {
		const apiUrlCreator = getApiUrlCreator();
		if (live) {
			void enableLiveDiff({ catalogName, articlePath, oldScope: "HEAD", view, apiUrlCreator, router });
			return;
		}
		setDiffEnabled(true);
		if (!isRevision) {
			setLiveDiffState(true, "HEAD", extractCatalogName(catalogName));
			if (typeof refreshPage === "function") void refreshPage();
			return;
		}
		router.pushQuery({
			...(router.query || {}),
			diff: "1",
		});
	}, [live, view, catalogName, articlePath, router, isRevision, getApiUrlCreator]);

	/** Returns `true` when disabling goes the URL path and reloads the page itself. */
	const disable = useCallback(() => {
		if (live) {
			disableLiveDiff(router);
			return false;
		}
		setDiffEnabled(false);
		if (!isRevision) {
			setLiveDiffState(false, undefined);
			if (router.query?.diff) {
				router.pushQuery({ ...(router.query || {}), diff: undefined, oldScope: undefined });
			} else if (typeof refreshPage === "function") {
				void refreshPage();
			}
			return true;
		}
		if (!router.query?.diff) return false;
		router.pushQuery({ ...(router.query || {}), diff: undefined });
		return true;
	}, [isRevision, live, router]);

	const toggle = useCallback(() => {
		const next = !diffEnabled;
		setPreferredDiffEnabled(next);
		return next ? enable() : disable();
	}, [diffEnabled, enable, disable]);

	const isCurrentArticle = useCallback(
		(catalogRelativePath: string) => !!catalogName && Path.join(catalogName, catalogRelativePath) === articlePath,
		[catalogName, articlePath],
	);

	return { enable, disable, toggle, isOn: diffEnabled, isCurrentArticle };
};

export const useDiffToggle = () => useDiffSwitch().toggle;
