/** biome-ignore-all lint/style/useNamingConvention: Confluence REST payloads name their links `_links` */
import ConfluenceServerAPI from "@ext/confluence/core/api/ConfluenceServerAPI";
import generateConfluenceArticleLink from "@ext/confluence/core/logic/generateConfluenceArticleLink";
import type ConfluenceStorageData from "@ext/confluence/core/model/ConfluenceStorageData";
import attachmentLink from "@ext/confluence/core/server/logic/HTMLElements/attachmentLink";
import pageLink from "@ext/confluence/core/server/logic/HTMLElements/pageLink";
import type ConfluenceServerSourceData from "@ext/confluence/core/server/model/ConfluenceServerSourceData.schema";

const mockHttpFetch = jest.fn();

jest.mock("@app/resolveModule/frontend", () => ({
	__esModule: true,
	default: (name: string) => (name === "httpFetch" ? mockHttpFetch : undefined),
}));

const domain = "https://confluence.example.com";

const json = (body: unknown, status = 200) => ({
	status,
	body: {},
	headers: { get: () => "application/json" },
	text: async () => JSON.stringify(body),
});

const currentUser = {
	displayName: "Confluence User",
	username: "user",
	profilePicture: { path: "/wiki/confluence/images/avatar.png" },
};

describe.each([
	["https://confluence.example.com/confluence", "/confluence", "/confluence"],
	["https://confluence.example.com/confluence", "", "/confluence"],
	["https://confluence.example.com", "", ""],
])("imported links from %s with API prefix %s", (domain, prefix, context) => {
	beforeEach(() => mockHttpFetch.mockReset());

	test.each(["page", "attachment"])("resolves a %s link without duplicating the context path", async (kind) => {
		mockHttpFetch.mockResolvedValueOnce(
			json({ results: [{ id: "1", _links: { webui: `${prefix}/display/SPACE/Page` } }] }),
		);
		if (kind === "attachment") {
			mockHttpFetch.mockResolvedValueOnce(
				json({
					results: [
						{
							id: "2",
							title: "file.pdf",
							extensions: { mediaType: "application/pdf", fileSize: 10 },
							_links: {
								webui: `${prefix}/download/attachments/1/file.pdf`,
								download: `${prefix}/download/attachments/1/file.pdf`,
							},
						},
					],
				}),
			);
		}
		const node = document.createElement("div");
		node.innerHTML =
			'<ri:page ri:content-title="Page"></ri:page><ri:attachment ri:filename="file.pdf"></ri:attachment>';
		const convert = kind === "page" ? pageLink : attachmentLink;
		const result = await convert(node, {
			data: { domain, token: "token" } as ConfluenceServerSourceData,
			confluencePageUrl: `${domain}/display/SPACE/Source`,
			save: jest.fn(),
		});
		expect(result.marks[0].attrs.href).toBe(
			`https://confluence.example.com${context}${kind === "page" ? "/display/SPACE/Page" : "/download/attachments/1/file.pdf"}`,
		);
	});
});

describe("ConfluenceServerAPI context paths", () => {
	const contextApi = new ConfluenceServerAPI({
		domain: "https://confluence.example.com/wiki/confluence/",
		token: "token",
	} as ConfluenceServerSourceData);

	beforeEach(() => mockHttpFetch.mockReset());

	test("checks the user under the complete context path and resolves the avatar once", async () => {
		mockHttpFetch.mockResolvedValueOnce(json(currentUser));

		const user = await contextApi.getUser();

		expect(mockHttpFetch).toHaveBeenCalledWith(
			"https://confluence.example.com/wiki/confluence/rest/api/user/current",
			{ headers: { Authorization: "Bearer token" } },
		);
		expect(user.avatarUrl).toBe("https://confluence.example.com/wiki/confluence/images/avatar.png");
	});

	test.each([
		"/wiki/confluence/rest/api/space/SPACE/content/page?start=1",
		"/rest/api/space/SPACE/content/page?start=1",
		"https://confluence.example.com/wiki/confluence/rest/api/space/SPACE/content/page?start=1",
	])("imports subsequent pages linked as %s", async (next) => {
		mockHttpFetch
			.mockResolvedValueOnce(json({ results: [page("1")], _links: { next } }))
			.mockResolvedValueOnce(json({ results: [page("2")], _links: {} }));

		const articles = await contextApi.getArticles(storageData);

		expect(articles.map((article) => article.id)).toEqual(["1", "2"]);
		expect(mockHttpFetch.mock.calls[1][0]).toBe(
			"https://confluence.example.com/wiki/confluence/rest/api/space/SPACE/content/page?start=1",
		);
	});

	test.each(["/wiki/confluence/download/attachments/1/image.png", "/download/attachments/1/image.png"])(
		"downloads an attachment linked as %s",
		async (link) => {
			mockHttpFetch.mockResolvedValueOnce({
				status: 200,
				body: {},
				headers: { get: () => "image/png" },
				arrayBuffer: async () => new Uint8Array([1, 2, 3]).buffer,
			});

			const attachment = await contextApi.downloadAttachment(link);

			expect(attachment.size).toBe(3);
			expect(mockHttpFetch.mock.calls[0][0]).toBe(
				"https://confluence.example.com/wiki/confluence/download/attachments/1/image.png",
			);
		},
	);

	test("keeps an external avatar URL without sending the token to that host", async () => {
		mockHttpFetch.mockResolvedValueOnce(
			json({ ...currentUser, profilePicture: { path: "https://avatar.example.com/user.png" } }),
		);

		const user = await contextApi.getUser();

		expect(user.avatarUrl).toBe("https://avatar.example.com/user.png");
		expect(mockHttpFetch).toHaveBeenCalledTimes(1);
	});

	test("does not send the Confluence token to an external download URL", async () => {
		await expect(contextApi.downloadAttachment("https://other.example.com/file.png")).rejects.toMatchObject({
			field: "url",
			props: { messageTemplate: { key: "confluence.connection.invalid-response" } },
		});
		expect(mockHttpFetch).not.toHaveBeenCalled();
	});

	test.each(["/display/SPACE/~page", "/wiki/confluence/display/SPACE/~page"])(
		"preserves the context in an original article link: %s",
		(linkUi) => {
			expect(
				generateConfluenceArticleLink(
					{ domain: "https://confluence.example.com/wiki/confluence", linkUi } as Parameters<
						typeof generateConfluenceArticleLink
					>[0],
					false,
				),
			).toBe("https://confluence.example.com/wiki/confluence/display/SPACE/%7Epage");
		},
	);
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
