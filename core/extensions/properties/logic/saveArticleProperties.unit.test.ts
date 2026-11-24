/** biome-ignore-all lint/style/useNamingConvention: Jest ESM mock markers */
import { awaitPendingArticleWrite } from "@core/FileStructue/Article/pendingArticleWrite";
import type { ClientArticleProps } from "@core/SitePresenter/SitePresenter";
import type ApiUrlCreator from "@core-ui/ApiServices/ApiUrlCreator";
import { moveArticleProperty, saveArticleProperty, saveArticleProps } from "./saveArticleProperties";

const mockFetch = jest.fn();

jest.mock("@core-ui/ApiServices/FetchService", () => ({
	__esModule: true,
	default: { fetch: (...args: unknown[]) => mockFetch(...args) },
}));

const CATALOG_NAME = "catalog";

const apiUrlCreator = {
	catalogName: CATALOG_NAME,
	updateItemProps: () => "updateItemProps",
	updateArticleProperty: (articlePath: string) => `updateArticleProperty:${articlePath}`,
	moveArticleProperty: (articlePath: string) => `moveArticleProperty:${articlePath}`,
} as unknown as ApiUrlCreator;

/** Starts `write` with the request held open and reports whether a read of `articlePath` waited for it. */
const readWaitsFor = async (articlePath: string, write: () => Promise<unknown>) => {
	let land!: (response: { ok: boolean }) => void;
	mockFetch.mockReturnValueOnce(new Promise((resolve) => (land = resolve)));

	const written = write();
	let settled = false;
	const read = awaitPendingArticleWrite(CATALOG_NAME, articlePath).then(() => {
		settled = true;
	});

	await Promise.resolve();
	await Promise.resolve();
	const settledWhileWriting = settled;

	land({ ok: true });
	await written;
	await read;

	return { settledWhileWriting, settledAfterWrite: settled };
};

describe("article property writes keep the article pending for a concurrent read", () => {
	beforeEach(() => mockFetch.mockReset());

	test("the property list of the open article", async () => {
		const articleProps = { ref: { path: "catalog/first.md" }, title: "First" } as ClientArticleProps;

		const result = await readWaitsFor("catalog/first.md", () =>
			saveArticleProps(apiUrlCreator, { ...articleProps, properties: [{ id: "status", value: ["done"] }] }),
		);

		expect(result).toEqual({ settledWhileWriting: false, settledAfterWrite: true });
		expect(JSON.parse(mockFetch.mock.calls[0][1])).toMatchObject({
			ref: { path: "catalog/first.md" },
			properties: [{ id: "status", value: ["done"] }],
		});
	});

	test("one property of another article, the way a view moves a card", async () => {
		const result = await readWaitsFor("catalog/second.md", () =>
			saveArticleProperty(apiUrlCreator, "catalog/second.md", "status", "done"),
		);

		expect(result).toEqual({ settledWhileWriting: false, settledAfterWrite: true });
		expect(mockFetch.mock.calls[0][0]).toBe("updateArticleProperty:catalog/second.md");
	});

	test("a property moved to another value, the way dropping an article into a group does", async () => {
		const result = await readWaitsFor("catalog/third.md", () =>
			moveArticleProperty(apiUrlCreator, "catalog/third.md", "status", "todo", "done"),
		);

		expect(result).toEqual({ settledWhileWriting: false, settledAfterWrite: true });
		expect(mockFetch.mock.calls[0][0]).toBe("moveArticleProperty:catalog/third.md");
		expect(JSON.parse(mockFetch.mock.calls[0][1])).toEqual({ from: "todo", to: "done" });
	});
});
