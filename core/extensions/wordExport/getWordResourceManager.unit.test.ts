import type Context from "@core/Context/Context";
import type ResourceManager from "@core/Resource/ResourceManager";
import getWordResourceManager from "@ext/wordExport/getWordResourceManager";
import type { AddOptionsWord, WordRenderContext } from "@ext/wordExport/options/WordTypes";

const mockFragmentReader = {} as ResourceManager;
const mockFragmentResources = { withContext: jest.fn(() => mockFragmentReader) } as unknown as ResourceManager;

jest.mock("@ext/markdown/elements/fragment/logic/resolveFragment", () => ({
	parseFragment: async () => ({ parsedContext: { getResourceManager: () => mockFragmentResources } }),
}));

const ctx = {} as Context;
const articleResources = {} as ResourceManager;
const wordRenderContext = {
	parserContext: { createContext: () => ({}) },
	resourceManager: articleResources,
	ctx,
} as unknown as WordRenderContext;

describe("getWordResourceManager", () => {
	test("reads a fragment's resources with the request, so its LFS objects can be fetched", async () => {
		const fragment = { fragment: { article: {}, owner: {} } } as unknown as AddOptionsWord;

		expect(await getWordResourceManager(fragment, wordRenderContext)).toBe(mockFragmentReader);
		expect(mockFragmentResources.withContext).toHaveBeenCalledWith(ctx);
	});

	test("outside a fragment keeps the article's resources", async () => {
		expect(await getWordResourceManager({}, wordRenderContext)).toBe(articleResources);
	});
});
