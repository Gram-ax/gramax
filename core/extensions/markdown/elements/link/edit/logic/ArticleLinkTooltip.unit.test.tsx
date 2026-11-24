import type { ClientArticleProps, ClientCatalogProps } from "@core/SitePresenter/SitePresenter";
import ApiUrlCreator from "@core-ui/ApiServices/ApiUrlCreator";
import { useGetResource } from "@core-ui/ContextServices/ResourceService/hooks/useGetResource";
import { loadInternalData } from "@core-ui/ContextServices/ResourceService/utils/utils";
import { CatalogStoreProvider } from "@core-ui/stores/CatalogPropsStore/CatalogPropsStore.provider";
import {
	ArticleTooltipProvider,
	getLinkedCatalogName,
} from "@ext/markdown/elements/link/edit/logic/ArticleLinkTooltip";
import { act, render } from "@testing-library/react";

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
