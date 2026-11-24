import type PageDataContext from "@core/Context/PageDataContext";
import type { ArticleDiffData } from "@core/SitePresenter/types/ArticlePage";
import { PageDataContextContext } from "@core-ui/ContextServices/PageDataContext";
import { DiffStoreProvider } from "@core-ui/stores/DiffStore/DiffStore.provider";
import { setDiffEnabled } from "@ext/git/core/Diff/components/store/DiffViewModeStore";
import { renderHook } from "@testing-library/react";
import { createElement, type ReactNode } from "react";
import { useIsDiffView } from "./useIsDiffView";

const ARTICLE_DIFF: ArticleDiffData = { sideBarData: null, scope: null, oldScope: null };

const renderIsDiffView = (hasArticleDiff: boolean, isReadOnly: boolean) => {
	const pageData = { conf: { isReadOnly } } as PageDataContext;
	const diff = hasArticleDiff ? ARTICLE_DIFF : undefined;
	const wrapper = ({ children }: { children: ReactNode }) =>
		createElement(
			PageDataContextContext.Provider,
			{ value: pageData },
			createElement(DiffStoreProvider, { diff, children }),
		);
	return renderHook(() => useIsDiffView(), { wrapper }).result.current;
};

describe("useIsDiffView", () => {
	afterEach(() => setDiffEnabled(false));

	it.each([
		{ resourceDiff: false, articleDiff: false, readOnly: false, expected: false },
		{ resourceDiff: true, articleDiff: false, readOnly: false, expected: true },
		{ resourceDiff: true, articleDiff: false, readOnly: true, expected: true },
		{ resourceDiff: false, articleDiff: true, readOnly: false, expected: true },
		{ resourceDiff: false, articleDiff: true, readOnly: true, expected: false },
	])(
		"resource diff $resourceDiff, article diff $articleDiff, read-only $readOnly → $expected",
		({ resourceDiff, articleDiff, readOnly, expected }) => {
			setDiffEnabled(resourceDiff);

			expect(renderIsDiffView(articleDiff, readOnly)).toBe(expected);
		},
	);
});
