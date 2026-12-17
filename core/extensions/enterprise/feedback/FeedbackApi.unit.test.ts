import FeedbackApi from "./FeedbackApi";

const ARTICLE = {
	catalog: "vklady",
	article: "dokhodnyy",
	title: "Доходный",
	file: "vklady/dokhodnyy.md",
	catalogTitle: "Вклады",
	titlePath: ["Основная линейка"],
	portalUrl: "https://portal.bank.ru",
};
const BASE = "https://ges/enterprise/modules/feedback";

const answer = (status: number, body?: unknown) =>
	({ ok: status >= 200 && status < 300, status, json: async () => body }) as Response;

const fetchMock = jest.fn();
const call = () => {
	const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
	return { url, method: init.method, body: init.body && JSON.parse(init.body as string), headers: init.headers };
};

beforeEach(() => {
	fetchMock.mockReset();
	global.fetch = fetchMock as never;
});

const api = new FeedbackApi("https://ges", "reader-token");

describe("FeedbackApi", () => {
	test("reads the threads of an article and the reader by the catalog name and the article path", async () => {
		const me = { name: "Maria", color: "abcd1234" };
		fetchMock.mockResolvedValue(answer(200, { threads: [{ id: "1" }], me }));

		await expect(api.listComments(ARTICLE)).resolves.toEqual({ threads: [{ id: "1" }], me });
		expect(call()).toMatchObject({
			url: `${BASE}/comments/get?catalog=vklady&article=dokhodnyy`,
			method: "GET",
			body: undefined,
			headers: { Authorization: "Bearer reader-token" },
		});
	});

	test("posts a comment with the article and answers saved on 201", async () => {
		fetchMock.mockResolvedValue(answer(201, { id: "5" }));
		const quote = { text: "8,5%", before: "ставка ", after: " годовых" };

		await expect(api.addComment(ARTICLE, { text: "**hi**", quote, parentId: "1", replyTo: "2" })).resolves.toEqual({
			success: true,
		});
		expect(call()).toMatchObject({
			url: `${BASE}/comments/add`,
			method: "POST",
			body: { ...ARTICLE, text: "**hi**", quote, parentId: "1", replyTo: "2" },
		});
	});

	test("edits and deletes a comment by its id in the body", async () => {
		fetchMock.mockResolvedValue(answer(204));

		await expect(api.editComment("17", "new")).resolves.toEqual({ success: true });
		expect(call()).toMatchObject({ url: `${BASE}/comments/edit`, method: "POST", body: { id: "17", text: "new" } });

		fetchMock.mockClear();
		await expect(api.deleteComment("17")).resolves.toEqual({ success: true });
		expect(call()).toMatchObject({ url: `${BASE}/comments/delete`, method: "POST", body: { id: "17" } });
	});

	test("reads and puts the vote of the reader", async () => {
		fetchMock.mockResolvedValue(answer(200, { value: 2 }));
		await expect(api.getRating(ARTICLE)).resolves.toEqual({ value: 2 });
		expect(call()).toMatchObject({ url: `${BASE}/rating/get?catalog=vklady&article=dokhodnyy`, method: "GET" });

		fetchMock.mockReset();
		fetchMock.mockResolvedValue(answer(204));
		await expect(api.setRating(ARTICLE, 5)).resolves.toEqual({ success: true });
		expect(call()).toMatchObject({ url: `${BASE}/rating/set`, method: "POST", body: { ...ARTICLE, value: 5 } });
	});
});
