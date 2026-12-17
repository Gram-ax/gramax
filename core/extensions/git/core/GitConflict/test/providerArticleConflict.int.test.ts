import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import getApp from "@app/node/app";
import type Application from "@app/types/Application";
import type { Catalog } from "@core/FileStructue/Catalog/Catalog";
import type { GitMergeResultContent } from "@ext/git/actions/MergeConflictHandler/model/GitMergeResultContent";
import articleEditParse from "@ext/git/core/GitConflict/logic/articleEditParse";
import partitionArticleConflicts from "@ext/git/core/GitConflict/logic/partitionArticleConflicts";

let root: string;
let app: Application;
let catalog: Catalog;

const conflicted = (title: string) =>
	`---\ntitle: ${title}\n---\n\n<<<<<<< HEAD\nMine\n=======\nIncoming\n>>>>>>> main\n`;

const file = (path: string, title: string) => ({ content: conflicted(title), path }) as GitMergeResultContent;

describe("A conflict in an article a provider owns", () => {
	beforeAll(async () => {
		root = mkdtempSync(join(tmpdir(), "gx-provider-conflict-"));
		for (const [path, content] of [
			["docs/.doc-root.yaml", "title: Docs\n"],
			["docs/article.md", "---\ntitle: Article\n---\n\nPlain text\n"],
			["docs/.gramax/fragments/note.md", conflicted("Note")],
			["docs/.gramax/inbox/todo.md", conflicted("Todo")],
			["untouched/.doc-root.yaml", "title: Untouched\n"],
			["untouched/.gramax/inbox/todo.md", conflicted("Todo")],
		]) {
			mkdirSync(dirname(join(root, path)), { recursive: true });
			writeFileSync(join(root, path), content);
		}
		process.env.ROOT_PATH = root;
		delete global.app;
		app = await getApp();
		catalog = await app.wm.current().getContextlessCatalog("docs");
	}, 60_000);

	afterAll(() => {
		rmSync(root, { recursive: true, force: true });
		delete global.app;
	});

	test("is answered in the article, not in the merge editor", async () => {
		const note = file(".gramax/fragments/note.md", "Note");

		const { fallback, inline } = await partitionArticleConflicts(
			[note],
			catalog,
			articleEditParse(app.parser, app.parserContextFactory, catalog),
		);

		expect(fallback).toEqual([]);
		expect(inline).toEqual([{ ...note, unresolvedCount: 1 }]);
	});

	// Applying a template copies it into the article, so an unanswered one would carry git's markers
	// there. The list the picker reads is where it learns to refuse.
	test("is marked on the item the picker offers", async () => {
		const path = ".gramax/fragments/note.md";
		jest.spyOn(catalog.repo, "conflictManifest", "get").mockReturnValue({
			read: async () => ({
				files: { [path]: { path, properties: [], unresolvedCount: 1 } },
				moves: {},
				operations: {},
			}),
		} as never);

		const items = await catalog.customProviders.fragmentProvider.getItems();

		expect(items).toEqual([expect.objectContaining({ hasConflict: true, id: "note" })]);
	});

	// The inbox reads its notes when the reader opens it, not when the catalog is read, so a conflict
	// can reach the ingest before the provider has ever looked at the file it belongs to. The catalog
	// here is a second one, which nothing in this suite has asked for notes.
	test("is answered there even when the provider has not read it yet", async () => {
		const todo = file(".gramax/inbox/todo.md", "Todo");
		const untouched = await app.wm.current().getContextlessCatalog("untouched");
		expect(await untouched.customProviders.inboxProvider.getArticle("todo")).toBeUndefined();

		const { fallback, inline } = await partitionArticleConflicts(
			[todo],
			untouched,
			articleEditParse(app.parser, app.parserContextFactory, untouched),
		);

		expect(fallback).toEqual([]);
		expect(inline).toEqual([{ ...todo, unresolvedCount: 1 }]);
	});

	// The sync writes the note while the panel is open, so the provider holds a list from before it
	// existed. Answering from that list leaves the conflict to the merge editor.
	test("is answered for a note that arrived after the provider read", async () => {
		const untouched = await app.wm.current().getContextlessCatalog("untouched");
		await untouched.customProviders.inboxProvider.getArticleList();
		writeFileSync(join(root, "untouched/.gramax/inbox/later.md"), conflicted("Later"));
		const later = file(".gramax/inbox/later.md", "Later");

		const { fallback, inline } = await partitionArticleConflicts(
			[later],
			untouched,
			articleEditParse(app.parser, app.parserContextFactory, untouched),
		);

		expect(fallback).toEqual([]);
		expect(inline).toEqual([{ ...later, unresolvedCount: 1 }]);
	});
});
