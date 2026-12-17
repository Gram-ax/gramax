import type { IndexingArticle } from "@ics/article-search/data/index";
import { BoundedTransactionWriter } from "./BoundedTransactionWriter";

const MB = 1024 * 1024;

const articleOf = (id: string, size: number) =>
	({ id, items: { entries: [{ text: "x".repeat(size) }] } }) as unknown as IndexingArticle;

const createWriter = () => {
	const index = { putArticle: jest.fn(), deleteArticle: jest.fn(), commit: jest.fn(async () => {}) };
	return { index, writer: new BoundedTransactionWriter(index) };
};

describe("Writing a large index", () => {
	test("a transaction ends once it holds 4 MB of text", () => {
		const { index, writer } = createWriter();

		for (let i = 0; i < 4; i++) writer.putArticle(articleOf(String(i), MB));

		expect(index.commit).toHaveBeenCalledTimes(1);
	});

	test("the count starts over after a commit", () => {
		const { index, writer } = createWriter();

		for (let i = 0; i < 7; i++) writer.putArticle(articleOf(String(i), MB));

		expect(index.commit).toHaveBeenCalledTimes(1);
		writer.putArticle(articleOf("next", MB));
		expect(index.commit).toHaveBeenCalledTimes(2);
	});

	test("an article with no items adds nothing", () => {
		const { index, writer } = createWriter();

		writer.putArticle({ id: "empty" } as IndexingArticle);

		expect(index.putArticle).toHaveBeenCalledTimes(1);
		expect(index.commit).not.toHaveBeenCalled();
	});
});
