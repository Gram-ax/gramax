import type { Router } from "@core/Api/Router";
import { useRouter } from "@core/Api/useRouter";
import Path from "@core/FileProvider/Path/Path";
import ArticleViewService from "@core-ui/ContextServices/views/articleView/ArticleViewService";
import useWatch from "@core-ui/hooks/useWatch";
import { extractCatalogName } from "@core-ui/utils/extractCatalogName";
import { catalogOfPath } from "@core-ui/utils/stickyQueryParams";
import getSideBarData from "@ext/git/actions/Publish/logic/getSideBarData";
import getSideBarElementByModelIdx, {
	type SideBarElementData,
} from "@ext/git/actions/Publish/logic/getSideBarElementByModelIdx";
import { useResourceView } from "@ext/git/actions/Publish/logic/useResourceView";
import type SideBarData from "@ext/git/actions/Publish/model/SideBarData";
import type SideBarResourceData from "@ext/git/actions/Publish/model/SideBarResourceData";
import getCommitOidFromPathname from "@ext/git/actions/Revisions/logic/utils/getCommitOidFromPathname";
import { parsePathnameScope } from "@ext/git/actions/Revisions/logic/utils/parsePathnameScope";
import ProviderArticleDiffView from "@ext/git/core/Diff/components/ProviderArticleDiffView";
import { getPreferredDiffEnabled, setLiveDiffState } from "@ext/git/core/Diff/components/store/DiffPreferenceStore";
import { useDiffMode } from "@ext/git/core/Diff/logic/hooks/useDiffMode";
import type { TreeReadScope } from "@ext/git/core/GitCommands/model/GitCommandsModel";
import type { DiffFlattenTreeAnyItem } from "@ext/git/core/GitDiffItemCreator/RevisionDiffPresenter";
import { GitTreeScopeParser } from "@ext/versioning/GitTreeScopeParser";
import { useCallback, useRef } from "react";

interface SetArticleDiffViewProps {
	diff: DiffFlattenTreeAnyItem;
	useDefaultStyles: boolean;
	router: Router;
	scope?: TreeReadScope;
	deleteScope?: TreeReadScope;
	/** `markdown` opens the comparison in the source editor; the default keeps the article view. */
	mode?: "markdown";
}

interface SetArticleViewProps extends SetArticleDiffViewProps {
	data: SideBarElementData;
}

const setArticleView = (props: SetArticleViewProps) => {
	const { data, router, scope, deleteScope, useDefaultStyles, mode } = props;
	if (data.sideBarDataElement?.isResource) {
		const sideBarResourceData = data.sideBarDataElement as SideBarResourceData;
		const parentPath = sideBarResourceData.parentPath;

		const relativeTo = parentPath?.path ? new Path(parentPath.path) : undefined;
		const oldRelativeTo = parentPath?.oldPath ? new Path(parentPath.oldPath) : undefined;

		const resourceView = useResourceView({
			parentPath,
			id: data.relativeIdx ?? data.idx,
			resourcePath: new Path(data.sideBarDataElement.data.filePath.path),
			oldResourcePath: new Path(data.sideBarDataElement.data.filePath.oldPath),
			relativeTo,
			oldRelativeTo,
			filePath: data.sideBarDataElement.data.filePath,
			status: data.sideBarDataElement.data.status,
			newScope: scope,
			oldScope: deleteScope,
		});

		ArticleViewService.setView(() => resourceView, false);
	} else {
		const sideBarData = data.sideBarDataElement as SideBarData;
		const { cleanPath, scopeFromPathname } = parsePathnameScope(sideBarData.pathname);
		const effectiveDeleteScope = scope ? deleteScope : (scopeFromPathname ?? deleteScope);

		ArticleViewService.useArticleDefaultStyles = useDefaultStyles;
		ArticleViewService.setDefaultView();

		const diffEnabled = getPreferredDiffEnabled();
		const commitScoped = Boolean(scope || getCommitOidFromPathname(cleanPath));
		router.setPreventNextPushRefresh(false);
		if (!commitScoped) {
			setLiveDiffState(
				diffEnabled,
				diffEnabled ? GitTreeScopeParser.toString(effectiveDeleteScope) : undefined,
				diffEnabled ? extractCatalogName(catalogOfPath(cleanPath)) : undefined,
			);
			if (router.path === cleanPath) {
				if (typeof refreshPage === "function") void refreshPage();
				return;
			}
			void router.pushPath(cleanPath, {});
			return;
		}
		void router.pushPath(cleanPath, {
			diff: diffEnabled ? "1" : undefined,
			mode,
			scope: GitTreeScopeParser.toString(scope),
			oldScope: diffEnabled ? GitTreeScopeParser.toString(effectiveDeleteScope) : undefined,
		});
	}
};

const SetArticleDiffView = (props: SetArticleDiffViewProps) => {
	const { diff, router, scope, deleteScope, useDefaultStyles, mode } = props;
	const isProviderItem = diff.type === "item" && !!diff.provider && !diff.pathname;
	if (isProviderItem && scope && deleteScope && ["fragment", "template"].includes(diff.provider.type)) {
		const [entry] = getSideBarData([diff], true, false);
		ArticleViewService.setView(() => (
			<ProviderArticleDiffView entry={entry} oldScope={deleteScope} scope={scope} />
		));
		return;
	}

	const isResource = diff.type === "resource" || isProviderItem;
	const sideBarData = getSideBarData([diff], true, isResource);
	setArticleView({
		data: getSideBarElementByModelIdx(0, sideBarData),
		router,
		useDefaultStyles: useDefaultStyles,
		diff,
		scope,
		deleteScope,
		mode,
	});
};

const useSetArticleDiffView = (scope?: TreeReadScope, deleteScope?: TreeReadScope, mode?: "markdown") => {
	const { isWysiwyg, isMarkdown } = useDiffMode();
	const useDefaultStylesRef = useRef(isWysiwyg);
	const isMarkdownRef = useRef(isMarkdown);
	const router = useRouter();

	useWatch(() => {
		useDefaultStylesRef.current = isWysiwyg;
	}, [isWysiwyg]);

	useWatch(() => {
		isMarkdownRef.current = isMarkdown;
	}, [isMarkdown]);

	// biome-ignore lint/correctness/useExhaustiveDependencies: expected
	const SetArticleDiffViewMemo = useCallback(
		(diff: DiffFlattenTreeAnyItem) => {
			return SetArticleDiffView({
				diff,
				scope,
				deleteScope,
				mode: mode ?? (isMarkdownRef.current ? "markdown" : undefined),
				router,
				useDefaultStyles: useDefaultStylesRef.current,
			});
		},
		[scope, deleteScope, mode],
	);

	return SetArticleDiffViewMemo;
};

export default useSetArticleDiffView;
