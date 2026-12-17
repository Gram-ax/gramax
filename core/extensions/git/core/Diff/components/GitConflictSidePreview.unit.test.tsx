import type { ClientCatalogProps } from "@core/SitePresenter/SitePresenter";
import type ApiUrlCreator from "@core-ui/ApiServices/ApiUrlCreator";
import { ApiUrlCreatorStoreProvider } from "@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider";
import { CatalogStoreProvider } from "@core-ui/stores/CatalogPropsStore/CatalogPropsStore.provider";
import { GitConflictSidePreview } from "@ext/git/core/Diff/components/GitConflictSidePreview";
import { getReactNodeRenderers } from "@ext/git/core/Diff/logic/getReactNodeRenderers";
import type { GitConflictSideData } from "@ext/markdown/elements/gitConflict/edit/logic/gitConflictDocument";
import { render, waitFor } from "@testing-library/react";

const mockUseGetArticleContextData = jest.fn();

jest.mock("@core-ui/ScopedContextWrapper/useGetArticleContextData", () =>
	Object.defineProperty({ default: (...args: unknown[]) => mockUseGetArticleContextData(...args) }, "__esModule", {
		value: true,
	}),
);

jest.mock("@ext/git/core/Diff/logic/getReactNodeRenderers", () => {
	const actual = jest.requireActual("@ext/git/core/Diff/logic/getReactNodeRenderers");
	return {
		...actual,
		getReactNodeRenderers: jest.fn(actual.getReactNodeRenderers),
	};
});

describe("GitConflictSidePreview", () => {
	beforeEach(() => {
		jest.clearAllMocks();
	});

	test("loads incoming commit scope via useGetArticleContextData and supplies outer oldContext", async () => {
		const outerApi = { id: "outer" } as unknown as ApiUrlCreator;
		const outerCatalog = { basePath: "marketing", name: "marketing" } as unknown as ClientCatalogProps;
		const scopedApi = { id: "scoped" } as unknown as ApiUrlCreator;
		const scopedCatalog = {
			basePath: "marketing:commit-abc123",
			name: "marketing",
		} as unknown as ClientCatalogProps;

		mockUseGetArticleContextData.mockReturnValue({
			apiUrlCreator: scopedApi,
			articleProps: { ref: { path: "korotkie-video/scenarii.md" } },
			catalogProps: scopedCatalog,
			isLoading: false,
			loadFailed: false,
		});

		const side: GitConflictSideData = {
			author: "Author",
			content: [{ content: [{ text: "Incoming paragraph", type: "text" }], type: "paragraph" }],
			date: "2026-11-30T10:00:00.000Z",
			kind: "incoming",
			label: "origin/master",
			raw: "Incoming paragraph",
			source: { commitOid: "abc123", path: "korotkie-video/scenarii.md" },
		};

		const baseline = {
			content: [{ content: [{ text: "Mine paragraph", type: "text" }], type: "paragraph" }],
			type: "doc",
		};

		const { container, rerender } = render(
			<ApiUrlCreatorStoreProvider value={outerApi}>
				<CatalogStoreProvider data={outerCatalog}>
					<GitConflictSidePreview baseline={baseline} mode="unified" side={side} />
				</CatalogStoreProvider>
			</ApiUrlCreatorStoreProvider>,
		);

		await waitFor(() => expect(container.textContent).toContain("Incoming paragraph"));
		expect(mockUseGetArticleContextData).toHaveBeenCalledWith({
			articlePath: "marketing/korotkie-video/scenarii.md",
			catalogName: "marketing",
			scope: { commit: "abc123" },
		});
		expect(getReactNodeRenderers).toHaveBeenCalledWith({
			oldContext: { apiUrlCreator: outerApi, catalogProps: outerCatalog },
		});
		const callCountBeforeRerender = (getReactNodeRenderers as jest.Mock).mock.calls.length;

		rerender(
			<ApiUrlCreatorStoreProvider value={outerApi}>
				<CatalogStoreProvider data={outerCatalog}>
					<GitConflictSidePreview baseline={baseline} mode="unified" side={side} />
				</CatalogStoreProvider>
			</ApiUrlCreatorStoreProvider>,
		);

		expect((getReactNodeRenderers as jest.Mock).mock.calls.length).toBe(callCountBeforeRerender);
	});
});
