import type FileProvider from "@core/FileProvider/model/FileProvider";
import Path from "@core/FileProvider/Path/Path";
import type { Catalog } from "@core/FileStructue/Catalog/Catalog";
import type FileStructure from "@core/FileStructue/FileStructure";
import CommentProvider from "@ext/markdown/elements/comment/edit/logic/CommentProvider";

const notFound = () => Object.assign(new Error("not found"), { code: "NotFound" });

const article = (path: string, gone = false) => ({
	getContent: async () => "text",
	parsedContent: {
		isNull: async () => false,
		read: async (reader: (parsed: unknown) => Promise<void>) => {
			if (gone) throw notFound();
			return reader({ editTree: { content: [] } });
		},
		write: async () => undefined,
	},
	ref: { path: new Path(path) },
});

const provider = (articles: ReturnType<typeof article>[]) => {
	const contextual = {
		getContentItems: () => articles,
		getPathname: async (item: (typeof articles)[number]) => `/${item.ref.path.value}`,
		props: { language: "ru" },
	};
	const catalog = {
		ctx: () => contextual,
		events: { on: () => undefined },
		getContentItems: () => articles,
	} as unknown as Catalog;

	return new CommentProvider({} as FileProvider, {} as FileStructure, catalog, false);
};

const parser = { parse: async () => ({ editTree: { content: [] } }) } as never;
const parserContextFactory = { fromArticle: async () => ({}) } as never;

describe("comments of a catalog whose tree has moved on", () => {
	test("an article whose file is gone leaves the rest of the comments alone", async () => {
		const comments = provider([article("guides/catalog-structure.md", true), article("overview.md")]);

		await expect(comments.getCommentsByAuthors(parser, parserContextFactory, {} as never)).resolves.toBeDefined();
	});
});
