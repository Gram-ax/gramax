import MiniArticle from "@components/Article/MiniArticle";
import type PageDataContext from "@core/Context/PageDataContext";
import type { ClientArticleProps, ClientCatalogProps } from "@core/SitePresenter/SitePresenter";
import ApiUrlCreator from "@core-ui/ApiServices/ApiUrlCreator";
import { useGetResource } from "@core-ui/ContextServices/ResourceService/hooks/useGetResource";
import { loadInternalData } from "@core-ui/ContextServices/ResourceService/utils/utils";
import { CatalogStoreProvider } from "@core-ui/stores/CatalogPropsStore/CatalogPropsStore.provider";
import ArticleLinkTooltip, {
	ArticleTooltipProvider,
	getLinkedCatalogName,
} from "@ext/markdown/elements/link/edit/logic/ArticleLinkTooltip";
import { getStoredQuestionsByContent } from "@ext/markdown/elements/question/render/logic/getStoredQuestionsByContent";
import { act, fireEvent, render, screen } from "@testing-library/react";
import type { JSONContent } from "@tiptap/core";

const mockTooltipApiData: { value: unknown } = { value: null };

jest.mock("@core-ui/hooks/useApi", () => ({
	...jest.requireActual("@core-ui/hooks/useApi"),
	useApi: () => ({ call: jest.fn(), data: mockTooltipApiData.value }),
}));

jest.mock("@core-ui/ContextServices/ResourceService/utils/utils", () => ({
	checkLfsPointer: () => undefined,
	loadInternalData: jest.fn(() => new Promise(() => {})),
	loadExternalData: jest.fn(() => new Promise(() => {})),
	getNoParentResource: jest.fn(() => new Promise(() => {})),
}));

const ImageProbe = () => {
	useGetResource(() => {}, "./image.png");
	return null;
};

describe("ArticleTooltipProvider", () => {
	test("does not mount the question provider for an unavailable fragment", () => {
		const current = { name: "current" } as ClientCatalogProps;
		render(
			<ArticleTooltipProvider
				apiUrlCreator={new ApiUrlCreator("", "current", "current/a.md")}
				catalogProps={current}
				data={{ path: undefined, title: null, content: null, articleProps: undefined }}
				environment="test"
				pageDataContext={null}
				resourceProviderType="fragment"
			>
				<span>Fragment preview</span>
			</ArticleTooltipProvider>,
		);

		expect(screen.queryByText("Fragment preview")).toBeNull();
	});

	test("loads the preview's images from the catalog the linked article lives in", async () => {
		const current = { name: "current" } as ClientCatalogProps;
		const apiUrlCreator = new ApiUrlCreator("", "current", "current/a.md");
		const data = {
			path: "other/b.md",
			catalogName: "other",
			title: "B",
			content: null,
			articleProps: {} as ClientArticleProps,
		};

		render(
			<CatalogStoreProvider data={current}>
				<ArticleTooltipProvider
					apiUrlCreator={apiUrlCreator}
					catalogProps={current}
					data={data}
					environment="test"
					pageDataContext={null}
				>
					<ImageProbe />
				</ArticleTooltipProvider>
			</CatalogStoreProvider>,
		);
		await act(() => new Promise<void>((resolve) => setTimeout(resolve, 0)));

		const [[props]] = jest.mocked(loadInternalData).mock.calls;
		const url = props.apiUrlCreator.getArticleResource(props.src, undefined, props.catalogName).toString();
		expect(url).toContain("catalogName=other");
		expect(url).toContain(`articlePath=${encodeURIComponent("other/b.md")}`);
	});

	test("renders an article preview containing a question without throwing", () => {
		const current = { name: "current" } as ClientCatalogProps;
		const apiUrlCreator = new ApiUrlCreator("", "current", "current/a.md");
		const content: JSONContent = {
			type: "doc",
			content: [
				{
					type: "question",
					attrs: { id: "q1", type: "one", required: false },
					content: [
						{ type: "paragraph", content: [{ type: "text", text: "Which color?" }] },
						{
							type: "questionAnswer",
							attrs: { answerId: "a1", questionId: "q1", type: "radio" },
							content: [{ type: "paragraph", content: [{ type: "text", text: "Blue" }] }],
						},
					],
				},
			],
		};
		const data = {
			path: "current/with-question.md",
			catalogName: "current",
			title: "With Question",
			content,
			questions: getStoredQuestionsByContent(content),
			articleProps: {} as ClientArticleProps,
		};

		render(
			<CatalogStoreProvider data={current}>
				<ArticleTooltipProvider
					apiUrlCreator={apiUrlCreator}
					catalogProps={current}
					data={data}
					environment="test"
					pageDataContext={{ user: { isGuest: false } } as PageDataContext}
				>
					<MiniArticle content={data.content} title={data.title} />
				</ArticleTooltipProvider>
			</CatalogStoreProvider>,
		);

		expect(screen.getByText("Which color?")).toBeTruthy();
		const answerText = screen.getByText("Blue");
		expect(answerText).toBeTruthy();
		expect(answerText.closest(".invisible")).toBeNull();
	});

	test("renders a logic-path article preview when articleProps is undefined", () => {
		const apiUrlCreator = new ApiUrlCreator("", "current", "current/a.md");
		const data = {
			path: undefined,
			articlePath: "other/b.md",
			catalogName: "other",
			title: "Linked article",
			content: {
				type: "doc",
				content: [{ type: "paragraph", content: [{ type: "text", text: "Preview body" }] }],
			},
			questions: {},
			articleProps: undefined,
		};

		render(
			<ArticleTooltipProvider
				apiUrlCreator={apiUrlCreator}
				catalogProps={null}
				data={data}
				environment="test"
				pageDataContext={null}
			>
				<MiniArticle content={data.content} title={data.title} />
			</ArticleTooltipProvider>,
		);

		expect(screen.getByText("Linked article")).toBeTruthy();
		expect(screen.getByText("Preview body")).toBeTruthy();
	});

	test("passes resourceScope to ResourceService for a workspace fragment preview", async () => {
		jest.mocked(loadInternalData).mockClear();
		const current = { name: "docs" } as ClientCatalogProps;
		const apiUrlCreator = new ApiUrlCreator("", "docs", "docs/a.md");
		const data = {
			path: "tools/fragments/pic.md",
			title: "Pic",
			content: { type: "doc", content: [] },
			articleProps: {} as ClientArticleProps,
		};

		render(
			<CatalogStoreProvider data={current}>
				<ArticleTooltipProvider
					apiUrlCreator={apiUrlCreator}
					catalogProps={current}
					data={data}
					environment="test"
					pageDataContext={null}
					resourceItemId="pic"
					resourceProviderType="fragment"
					resourceScope="workspace"
				>
					<ImageProbe />
				</ArticleTooltipProvider>
			</CatalogStoreProvider>,
		);
		await act(() => new Promise<void>((resolve) => setTimeout(resolve, 0)));

		const [[props]] = jest.mocked(loadInternalData).mock.calls;
		expect(props.articleScope).toBe("workspace");
		const url = props.apiUrlCreator
			.getArticleResource(props.src, undefined, props.catalogName, props.id, props.provider, props.articleScope)
			.toString();
		expect(url).toContain("catalogName=docs");
		expect(url).toContain("articlePath=pic");
		expect(url).toContain("providerType=fragment");
		expect(url).toContain("scope=workspace");
	});
});

describe("ArticleLinkTooltip fragment edit button", () => {
	afterEach(() => {
		jest.useRealTimers();
		jest.restoreAllMocks();
	});

	const renderTooltip = async (foreign: boolean) => {
		jest.useFakeTimers();
		mockTooltipApiData.value = {
			path: foreign ? "tools/fragments/req.md" : "docs/.gramax/fragments/req.md",
			title: "Requisites",
			content: [{ type: "paragraph", content: [{ type: "text", text: "Shared text" }] }],
			articleProps: {},
			foreign,
		};

		const anchor = document.createElement("span");
		document.body.appendChild(anchor);
		const apiUrlCreator = new ApiUrlCreator("", "docs", "docs/a.md");

		const view = render(
			<ArticleLinkTooltip
				apiUrlCreator={apiUrlCreator}
				catalogProps={{ name: "docs" } as ClientCatalogProps}
				closeHandler={jest.fn()}
				element={anchor}
				environment="test"
				getMark={() => undefined}
				pageDataContext={{ conf: { isReadOnly: false } } as PageDataContext}
				resourceItemId="req"
				resourceProviderType="fragment"
				resourceScope={foreign ? "workspace" : undefined}
				url={apiUrlCreator.getFragmentRenderData("req", foreign ? "workspace" : undefined)}
			/>,
		);

		fireEvent.mouseMove(anchor);
		await act(async () => {
			jest.advanceTimersByTime(550);
			await Promise.resolve();
			await Promise.resolve();
		});

		return {
			cleanup: () => {
				view.unmount();
				anchor.remove();
			},
		};
	};

	test("hides the edit button for a foreign workspace fragment", async () => {
		const { cleanup } = await renderTooltip(true);
		try {
			expect(screen.getByText("Shared text")).toBeTruthy();
			expect(screen.queryByRole("button", { name: "Edit fragment" })).toBeNull();
		} finally {
			cleanup();
		}
	});

	test("shows the edit button for a local catalog fragment", async () => {
		const { cleanup } = await renderTooltip(false);
		try {
			expect(screen.getByText("Shared text")).toBeTruthy();
			expect(screen.getByRole("button", { name: "Edit fragment" })).toBeTruthy();
		} finally {
			cleanup();
		}
	});
});

describe("getLinkedCatalogName", () => {
	test.each([
		["/other/folder/b", "other"],
		["/-/-/-/-/other/folder/b", "other"],
		["/gitlab.com/group/other/master/-/folder/b", "other"],
		["/gitlab.com/group/repo/master/other/folder/b", "other"],
	])("reads the catalog of %s", (href, catalogName) => {
		expect(getLinkedCatalogName(href)).toBe(catalogName);
	});
});
