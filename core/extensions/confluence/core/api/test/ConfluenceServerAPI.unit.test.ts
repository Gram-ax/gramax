/** biome-ignore-all lint/style/useNamingConvention: Confluence REST payloads name their links `_links` */
import ConfluenceServerAPI from "@ext/confluence/core/api/ConfluenceServerAPI";
import type ConfluenceStorageData from "@ext/confluence/core/model/ConfluenceStorageData";
import type ConfluenceServerSourceData from "@ext/confluence/core/server/model/ConfluenceServerSourceData.schema";

const mockHttpFetch = jest.fn();

jest.mock("@app/resolveModule/frontend", () => ({
	__esModule: true,
	default: (name: string) => (name === "httpFetch" ? mockHttpFetch : undefined),
}));

const domain = "https://confluence.example.com";

const json = (body: unknown) => ({
	status: 200,
	body: {},
	headers: { get: () => "application/json" },
	text: async () => JSON.stringify(body),
});

const gatewayTimeout = () => ({
	status: 504,
	body: {},
	headers: { get: () => "text/html" },
	text: async () => "<html><body>504 Gateway Time-out</body></html>",
});

const page = (id: string) => ({
	id,
	title: `Page ${id}`,
	_links: { webui: `/display/SPACE/${id}` },
	ancestors: [],
	body: { storage: { value: `<p>${id}</p>` } },
});

const api = new ConfluenceServerAPI({ domain, token: "token" } as ConfluenceServerSourceData);
const storageData = { id: "SPACE" } as ConfluenceStorageData;

describe("ConfluenceServerAPI.getArticles", () => {
	beforeEach(() => mockHttpFetch.mockReset());

	test("returns the pages of every listing page", async () => {
		mockHttpFetch
			.mockResolvedValueOnce(json({ results: [page("1"), page("2")], _links: { next: "/next-page" } }))
			.mockResolvedValueOnce(json({ results: [page("3")], _links: {} }));

		const articles = await api.getArticles(storageData);

		expect(articles.map((a) => a.id)).toEqual(["1", "2", "3"]);
	});

	test("fails when a listing page of a large space does not load", async () => {
		mockHttpFetch
			.mockResolvedValueOnce(json({ results: [page("1"), page("2")], _links: { next: "/next-page" } }))
			.mockResolvedValueOnce(gatewayTimeout());

		await expect(api.getArticles(storageData)).rejects.toThrow("504");
	});

	test("fails when the first listing page does not load", async () => {
		mockHttpFetch.mockResolvedValueOnce(gatewayTimeout());

		await expect(api.getArticles(storageData)).rejects.toThrow("504");
	});
});
