import { Article } from "@core/FileStructue/Article/Article";

const article = (props: Record<string, unknown>) =>
	new Article({
		content: "",
		fs: null as never,
		lastModified: 0,
		logicPath: "article",
		parent: null as never,
		props: props as never,
		ref: { path: { value: "article.md" } } as never,
	});

describe("Article.setMergedProps", () => {
	test("writes every key the merge decided, not only the ones an edit may touch", () => {
		const item = article({ description: "Mine", order: 1, tags: ["base"], title: "Mine" });

		item.setMergedProps({ description: "Mine", order: 3, tags: ["base", "theirs"], title: "Mine" } as never);

		expect(item.props as Record<string, unknown>).toEqual(
			expect.objectContaining({ order: 3, tags: ["base", "theirs"] }),
		);
	});

	test("drops a key the merge decided is gone", () => {
		const item = article({ description: "Mine", title: "Mine" });

		item.setMergedProps({ title: "Mine" } as never);

		expect((item.props as Record<string, unknown>).description).toBeUndefined();
	});
});
