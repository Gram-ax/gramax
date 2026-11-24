import type ApiUrlCreator from "@core-ui/ApiServices/ApiUrlCreator";
import FetchService from "@core-ui/ApiServices/FetchService";
import FragmentUpdateService from "@ext/markdown/elements/fragment/edit/components/FragmentUpdateService";

jest.mock("@core-ui/ApiServices/FetchService", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: { fetch: jest.fn() },
}));

const apiUrlCreator = {
	clearArticlesContentWithFragment: (id: string) => `clear:${id}`,
	getFragmentRenderData: (id: string, scope?: string) => `render:${scope ?? "catalog"}:${id}`,
} as unknown as ApiUrlCreator;

describe("fragment content updates", () => {
	const catalogNode = jest.fn();
	const scopeNode = jest.fn();

	beforeEach(() => {
		jest.mocked(FetchService.fetch).mockImplementation(
			async (url) =>
				({
					ok: true,
					json: async () => ({ content: [`content of ${url}`] }),
				}) as never,
		);
		FragmentUpdateService.addUpdateContent("both", catalogNode);
		FragmentUpdateService.addUpdateContent("both", scopeNode, "workspace");
	});

	afterEach(() => {
		FragmentUpdateService.removeUpdateContent("both", catalogNode);
		FragmentUpdateService.removeUpdateContent("both", scopeNode, "workspace");
		jest.resetAllMocks();
	});

	test("editing a catalog fragment reaches the catalog nodes with that id, not the scope ones", async () => {
		await FragmentUpdateService.updateContent("both", apiUrlCreator);

		expect(catalogNode).toHaveBeenCalledWith({ content: ["content of render:catalog:both"] });
		expect(scopeNode).not.toHaveBeenCalled();
	});

	test("deleting a catalog fragment clears only the catalog nodes with that id", () => {
		FragmentUpdateService.clearContent("both");

		expect(catalogNode).toHaveBeenCalledWith({ content: null });
		expect(scopeNode).not.toHaveBeenCalled();
	});

	test("a scope fragment is refreshed from its scope", async () => {
		await FragmentUpdateService.updateContent("both", apiUrlCreator, "workspace");

		expect(scopeNode).toHaveBeenCalledWith({ content: ["content of render:workspace:both"] });
		expect(catalogNode).not.toHaveBeenCalled();
		expect(FetchService.fetch).not.toHaveBeenCalledWith("clear:both");
	});

	test("a fragment that is not there shows why, in place of what its blocks showed before", async () => {
		const error = { reason: "not-found-in-scopes", id: "both", scopes: [] };
		jest.mocked(FetchService.fetch).mockResolvedValue({
			ok: true,
			json: async () => ({ id: "both", title: null, content: null, error }),
		} as never);

		await FragmentUpdateService.updateContent("both", apiUrlCreator, "workspace");

		expect(scopeNode).toHaveBeenCalledWith({ content: null, error });
	});

	test("a fragment the user may not read answers nothing, and its blocks keep what they show", async () => {
		jest.mocked(FetchService.fetch).mockResolvedValue({ ok: true, json: async () => null } as never);

		await expect(FragmentUpdateService.updateContent("both", apiUrlCreator, "workspace")).resolves.toBeUndefined();

		expect(scopeNode).not.toHaveBeenCalled();
	});
});
