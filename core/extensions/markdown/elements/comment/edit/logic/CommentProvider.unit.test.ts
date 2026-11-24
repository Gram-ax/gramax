import { createEventEmitter } from "@core/Event/EventEmitter";
import type FileProvider from "@core/FileProvider/model/FileProvider";
import Path from "@core/FileProvider/Path/Path";
import type { Catalog } from "@core/FileStructue/Catalog/Catalog";
import type CatalogEvents from "@core/FileStructue/Catalog/CatalogEvents";
import type FileStructure from "@core/FileStructue/FileStructure";
import type { CommentBlock } from "@core-ui/CommentBlock";
import type ParserContext from "@ext/markdown/core/Parser/ParserContext/ParserContext";
import * as yaml from "js-yaml";
import CommentProvider from "./CommentProvider";

jest.mock("@ext/markdown/core/Parser/ParserContext/PrivateParserContext", () => ({
	createPrivateParserContext: (context: unknown) => context,
}));

const articlePath = new Path("board/prd/article.md");

const storedComment = (content: string): CommentBlock<string> => ({
	comment: { dateTime: "2026-09-23T16:19:32.675Z", user: { mail: "a@example.com", name: "A" }, content },
	answers: [],
});

const createProvider = (initialFile: Record<string, CommentBlock<string>>) => {
	let file = yaml.dump(initialFile);
	const fp = {
		exists: jest.fn(async () => true),
		read: jest.fn(async () => file),
		write: jest.fn(async (_path: Path, content: string) => {
			file = content;
		}),
	} as unknown as FileProvider;
	const catalog = { events: createEventEmitter<CatalogEvents>() } as unknown as Catalog;
	const provider = new CommentProvider(fp, {} as FileStructure, catalog, false);
	const context = {
		parser: { editParse: async (content: string) => ({ content: [{ type: "text", text: content }] }) },
		formatter: { render: async (doc: { content: { text: string }[][] }) => doc.content[0][0].text },
	} as unknown as ParserContext;

	return { provider, context, readFile: () => yaml.load(file) as Record<string, CommentBlock<string>> };
};

describe("CommentProvider.saveComment", () => {
	test("keeps comments stored on disk when the provider has not loaded the article yet", async () => {
		const { provider, context, readFile } = createProvider({
			first: storedComment("first"),
			edited: storedComment("before edit"),
		});

		await provider.saveComment(
			"edited",
			{
				comment: {
					dateTime: "2026-09-23T16:19:32.675Z",
					user: { mail: "a@example.com", name: "A" },
					content: [{ type: "text", text: "after edit" }],
				},
				answers: [],
			},
			articlePath,
			context,
		);

		const saved = readFile();
		expect(Object.keys(saved).sort()).toEqual(["edited", "first"]);
		expect(saved.first.comment.content).toBe("first");
		expect(saved.edited.comment.content).toBe("after edit");
	});
});

describe("CommentProvider.getCommentsByAuthors", () => {
	const notFound = () => Object.assign(new Error("No such file or directory (os error 2)"), { code: "NotFound" });

	const articleOf = (path: string, getContent: () => Promise<string>) => ({
		ref: { path: new Path(path) },
		getContent,
		parsedContent: {
			isNull: async () => true,
			write: async () => undefined,
			read: async (fn: (p: unknown) => Promise<void>) => fn({ editTree: { type: "doc" } }),
		},
	});

	// The catalog lists an article whose file left the disk after the scan (deleted or renamed outside Gramax).
	const createCatalogWithMissingArticle = (files: Record<string, string> = {}) => {
		const fp = {
			rootPath: new Path("/workspace"),
			exists: jest.fn(async (path: Path) => path.value in files),
			read: jest.fn(async (path: Path) => {
				if (!(path.value in files)) throw notFound();
				return files[path.value];
			}),
			write: jest.fn(async (path: Path, content: string) => {
				files[path.value] = content;
			}),
		} as unknown as FileProvider;

		const articles = [
			articleOf("docs/present.md", async () => "present"),
			articleOf("docs/missing.md", async () => {
				throw notFound();
			}),
		];
		const catalog = {
			name: "docs",
			basePath: new Path("docs"),
			events: createEventEmitter<CatalogEvents>(),
			props: { language: "ru" },
			getContentItems: () => articles,
			getPathname: async (article: { ref: { path: Path } }) => `/${article.ref.path.value.replace(/\.md$/, "")}`,
			findItemByItemPath: (path: Path) => articles.find((a) => a.ref.path.value === path.value),
		};
		const contextual = catalog as unknown as Catalog;
		(catalog as unknown as { ctx: () => Catalog }).ctx = () => contextual;

		const fs = { events: createEventEmitter() } as unknown as FileStructure;
		const provider = new CommentProvider(fp, fs, contextual, true);
		const parser = { parse: async () => ({ editTree: { type: "doc" } }) };
		const parserContextFactory = { fromArticle: async () => ({}) };

		return { provider, parser, parserContextFactory, files };
	};

	test("counts the comments of a catalog whose article file is gone from the disk", async () => {
		const { provider, parser, parserContextFactory } = createCatalogWithMissingArticle();

		await expect(
			provider.getCommentsByAuthors(parser as never, parserContextFactory as never, {} as never, null),
		).resolves.toEqual({});
	});

	test("keeps the missing article out of the saved caches, so the next count reads it again", async () => {
		const { provider, parser, parserContextFactory, files } = createCatalogWithMissingArticle();

		await provider.getCommentsByAuthors(parser as never, parserContextFactory as never, {} as never, null);

		const saved = Object.entries(files).filter(([path]) => path.endsWith(".json"));
		expect(saved.length).toBeGreaterThan(0);
		for (const [, content] of saved) {
			expect(Object.keys(JSON.parse(content))).toEqual(["docs/present.md"]);
		}
	});

	test("counts the comments when the missing article is still in the comments cache from an earlier run", async () => {
		const cached = JSON.stringify({ "docs/missing.md": { comments: [], hash: 1 } });
		const { provider, parser, parserContextFactory } = createCatalogWithMissingArticle({
			".storage/docs/comments-count.json": cached,
			".storage/docs/comments-search.json": cached,
		});

		await expect(
			provider.getCommentsByAuthors(parser as never, parserContextFactory as never, {} as never, null),
		).resolves.toEqual({});
	});
});
