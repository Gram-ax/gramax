import { TextBlockTestHost } from "@components/HomePage/widgets/content/TextBlockTestHost";
import { ResourceServiceContext } from "@core-ui/ContextServices/ResourceService/store/ResourceStore.provider";
import { ArticlePropsStoreProvider } from "@core-ui/stores/ArticlePropsStore/ArticlePropsStore.provider";
import { CatalogStoreProvider } from "@core-ui/stores/CatalogPropsStore/CatalogPropsStore.provider";
import { renderHook } from "@testing-library/react";
import useSemiBlocksMenu from "./useSemiBlocksMenu";

test.each([true, false])("catalog actions respect embedded=%s even inside an article provider", (isEmbedded) => {
	const { result } = renderHook(() => useSemiBlocksMenu({ includeResources: true, isSmallEditor: false }), {
		wrapper: ({ children }) => (
			<TextBlockTestHost withToolbar={false}>
				<CatalogStoreProvider data={{ name: "catalog" } as never}>
					<ArticlePropsStoreProvider
						data={{ fileName: "article", ref: { path: "catalog/article.md" } } as never}
					>
						<ResourceServiceContext.Provider value={{ isEmbedded } as never}>
							{children}
						</ResourceServiceContext.Provider>
					</ArticlePropsStoreProvider>
				</CatalogStoreProvider>
			</TextBlockTestHost>
		),
	});
	const keys = result.current.renderedSections.flat().map((item) => item.key);
	for (const key of ["property", "fragments", "question", "scenario", "view"])
		expect(keys.includes(key)).toBe(!isEmbedded);
	for (const key of ["file", "image", "video", "tabs", "html"]) expect(keys).toContain(key);
});
