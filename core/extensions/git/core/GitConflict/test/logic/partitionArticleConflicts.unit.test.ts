import { ItemType } from "@core/FileStructue/Item/ItemType";
import type { GitMergeResultContent } from "@ext/git/actions/MergeConflictHandler/model/GitMergeResultContent";
import partitionArticleConflicts from "../../logic/partitionArticleConflicts";

const file = (path: string, content: string) => ({ path, content }) as GitMergeResultContent;

const catalog = (type: ItemType | null = ItemType.article) =>
	({
		customProviders: {},
		getItemRefPath: (path: { value: string }) => path,
		findItemByItemPath: (path: { value: string }) => {
			if (!type) return null;
			const isIndex = path.value.endsWith("/_index.md") || path.value === "_index.md";
			if (type === ItemType.category) return isIndex ? { type } : null;
			return isIndex ? null : { type };
		},
	}) as never;

const catalogWith = (items: Record<string, ItemType>) =>
	({
		customProviders: {},
		getItemRefPath: (path: { value: string }) => path,
		findItemByItemPath: (path: { value: string }) => (items[path.value] ? { type: items[path.value] } : null),
	}) as never;

describe("partitionArticleConflicts", () => {
	test("keeps a parseable article conflict out of the Monaco fallback", async () => {
		const editParse = jest.fn().mockResolvedValue({ type: "doc", content: [{ type: "gitConflict" }] });
		const input = file(
			"guide.md",
			"---\ntitle: Guide\n---\n\n<<<<<<< HEAD\nMine\n=======\nIncoming\n>>>>>>> main\n",
		);

		const result = await partitionArticleConflicts([input], catalog(), (_article, markdown) => editParse(markdown));

		expect(result).toEqual({ inline: [{ ...input, unresolvedCount: 1 }], fallback: [] });
		expect(editParse.mock.calls[0][0]).not.toContain("title: Guide");
		expect(editParse.mock.calls[0][0]).toContain("<<<<<<< HEAD\nMine\n=======\nIncoming\n>>>>>>> main");
	});

	test("records every unresolved block while the article is already parsed", async () => {
		const input = file("guide.md", "markers");
		const editParse = jest.fn().mockResolvedValue({
			content: [
				{ attrs: { resolution: null }, type: "gitConflict" },
				{ attrs: { resolution: "mine" }, type: "gitConflict" },
				{ attrs: { resolution: null }, type: "gitConflict" },
			],
			type: "doc",
		});

		const result = await partitionArticleConflicts([input], catalog(), (_article, markdown) => editParse(markdown));

		expect(result.inline).toEqual([{ ...input, unresolvedCount: 2 }]);
	});

	test("resolves a conflict in a category's own page in place", async () => {
		const editParse = jest.fn().mockResolvedValue({ type: "doc", content: [{ type: "gitConflict" }] });
		const input = file("space/ai/_index.md", "<<<<<<< HEAD\nMine\n=======\nIncoming\n>>>>>>> main\n");

		const result = await partitionArticleConflicts([input], catalog(ItemType.category), (_article, markdown) =>
			editParse(markdown),
		);

		expect(result).toEqual({ inline: [{ ...input, unresolvedCount: 1 }], fallback: [] });
	});

	test("uses the fallback for a non-article", async () => {
		const input = file("settings.yaml", "<<<<<<< HEAD\nMine\n=======\nIncoming\n>>>>>>> main\n");

		const result = await partitionArticleConflicts([input], catalog(null), jest.fn());

		expect(result).toEqual({ inline: [], fallback: [input] });
	});

	test("uses the fallback when the article cannot be parsed into a conflict node", async () => {
		const input = file("guide.md", "<<<<<<< HEAD\nMine\n=======\nIncoming\n>>>>>>> main\n");
		const editParse = jest.fn().mockRejectedValue(new Error("parse failed"));

		const result = await partitionArticleConflicts([input], catalog(), (_article, markdown) => editParse(markdown));

		expect(result).toEqual({ inline: [], fallback: [input] });
	});

	test("hands on an article whose markers are inside its property block", async () => {
		// The body is whole and holds no marker; the dispute is about properties, and only the ingest
		// can say what came of it, because only the ingest has the frozen sides.
		const input = file(
			"guide.md",
			"---\n<<<<<<< HEAD\ntitle: Mine\n=======\ntitle: Theirs\n>>>>>>> main\n---\n\nBody.\n",
		);
		const editParse = jest.fn().mockResolvedValue({ content: [{ type: "paragraph" }], type: "doc" });

		const result = await partitionArticleConflicts([input], catalog(), (_article, markdown) => editParse(markdown));

		expect(result).toEqual({ inline: [{ ...input, unresolvedCount: 1 }], fallback: [] });
		expect(editParse.mock.calls[0][0]).toBe("Body.");
	});

	test("keeps an unmarked article whose three sides are frozen in the article", async () => {
		const input = {
			...file("space/ai/_index.md", "---\ntitle: AI\n---\n\nMine.\n"),
			base: { oid: "base", path: "space/ai-old/_index.md" },
			incoming: { oid: "incoming", path: "space/ai/_index.md" },
			mineFallback: { oid: "mine", path: "space/ai/_index.md" },
		} as GitMergeResultContent;
		const editParse = jest.fn().mockResolvedValue({ content: [{ type: "paragraph" }], type: "doc" });

		const result = await partitionArticleConflicts([input], catalog(ItemType.category), (_article, markdown) =>
			editParse(markdown),
		);

		expect(result).toEqual({ inline: [{ ...input, unresolvedCount: 1 }], fallback: [] });
	});

	test("uses the fallback for an article with no marker anywhere", async () => {
		const input = file("guide.md", "---\ntitle: [unclosed\nmore: {a\n---\n\nBody.\n");
		const editParse = jest.fn().mockResolvedValue({ content: [{ type: "paragraph" }], type: "doc" });

		const result = await partitionArticleConflicts([input], catalog(), (_article, markdown) => editParse(markdown));

		expect(result).toEqual({ inline: [], fallback: [input] });
	});

	// The spec: a deleted article wraps the whole article. There are no markers to count — the file
	// git left behind is my version, whole — and the decision is still the reader's.
	test("keeps an article the repository deleted in the article", async () => {
		const editParse = jest.fn().mockResolvedValue({ content: [], type: "doc" });
		const input = {
			...file("guide.md", "---\ntitle: Guide\n---\n\nMy version.\n"),
			base: { oid: "base", path: "guide.md" },
			incoming: null,
			mineFallback: { oid: "mine", path: "guide.md" },
		} as GitMergeResultContent;

		const result = await partitionArticleConflicts([input], catalog(), (_article, markdown) => editParse(markdown));

		expect(result).toEqual({ inline: [{ ...input, unresolvedCount: 1 }], fallback: [] });
	});

	test("parses independent articles concurrently while preserving their order", async () => {
		const inputs = [file("first.md", "first"), file("second.md", "second"), file("third.md", "third")];
		let releaseParses: () => void;
		const parsesCanFinish = new Promise<void>((resolve) => {
			releaseParses = resolve;
		});
		let started = 0;
		const editParse = jest.fn(async () => {
			started++;
			await parsesCanFinish;
			return { type: "doc", content: [{ type: "gitConflict" }] };
		});

		const partition = partitionArticleConflicts(inputs, catalog(), editParse);
		await new Promise((resolve) => setTimeout(resolve, 0));
		const startedBeforeRelease = started;
		releaseParses!();

		await expect(partition).resolves.toEqual({
			inline: inputs.map((input) => ({ ...input, unresolvedCount: 1 })),
			fallback: [],
		});
		expect(startedBeforeRelease).toBe(3);
	});

	test("routes an article conflict to fallback when a sibling category exists", async () => {
		const input = file("docs/guide.md", "<<<<<<< HEAD\nMine\n=======\nIncoming\n>>>>>>> main\n");
		const editParse = jest.fn().mockResolvedValue({ type: "doc", content: [{ type: "gitConflict" }] });
		const targetCatalog = catalogWith({
			"docs/guide.md": ItemType.article,
			"docs/guide/_index.md": ItemType.category,
		});

		const result = await partitionArticleConflicts([input], targetCatalog, (_article, markdown) =>
			editParse(markdown),
		);

		expect(result).toEqual({ inline: [], fallback: [input] });
		expect(editParse).not.toHaveBeenCalled();
	});

	test("routes a category conflict to fallback when a sibling article exists", async () => {
		const input = file("docs/guide/_index.md", "<<<<<<< HEAD\nMine\n=======\nIncoming\n>>>>>>> main\n");
		const editParse = jest.fn().mockResolvedValue({ type: "doc", content: [{ type: "gitConflict" }] });
		const targetCatalog = catalogWith({
			"docs/guide.md": ItemType.article,
			"docs/guide/_index.md": ItemType.category,
		});

		const result = await partitionArticleConflicts([input], targetCatalog, (_article, markdown) =>
			editParse(markdown),
		);

		expect(result).toEqual({ inline: [], fallback: [input] });
		expect(editParse).not.toHaveBeenCalled();
	});

	test("routes a deleted-by-me article to fallback when a sibling category exists", async () => {
		const input = {
			base: { oid: "base", path: "docs/guide.md" },
			content: "",
			incoming: { oid: "incoming", path: "docs/guide.md" },
			mineFallback: null,
			path: "docs/guide.md",
		} as unknown as GitMergeResultContent;
		const targetCatalog = catalogWith({ "docs/guide/_index.md": ItemType.category });

		const result = await partitionArticleConflicts([input], targetCatalog, jest.fn());

		expect(result).toEqual({ inline: [], fallback: [input] });
	});

	test("routes a deleted-by-me category index to fallback when a sibling article exists", async () => {
		const input = {
			base: { oid: "base", path: "docs/guide/_index.md" },
			content: "",
			incoming: { oid: "incoming", path: "docs/guide/_index.md" },
			mineFallback: null,
			path: "docs/guide/_index.md",
		} as unknown as GitMergeResultContent;
		const targetCatalog = catalogWith({ "docs/guide.md": ItemType.article });

		const result = await partitionArticleConflicts([input], targetCatalog, jest.fn());

		expect(result).toEqual({ inline: [], fallback: [input] });
	});
});

test("takes an article deleted here and edited there, though the catalog no longer has it", async () => {
	const input = {
		base: { oid: "base", path: "guide.md" },
		content: "",
		incoming: { oid: "incoming", path: "guide.md" },
		mineFallback: null,
		path: "guide.md",
	} as unknown as GitMergeResultContent;

	const result = await partitionArticleConflicts([input], catalog(null), jest.fn());

	expect(result).toEqual({ fallback: [], inline: [{ ...input, unresolvedCount: 1 }] });
});

// The merge writes the incoming side back, and a watcher can put the article in the catalog before
// the sync gets here: it is still the article I deleted.
test("takes an article deleted here even when the catalog already shows it again", async () => {
	const input = {
		base: { oid: "base", path: "guide.md" },
		content: "---\ntitle: Guide\n---\n\nTheir edit.\n",
		incoming: { oid: "incoming", path: "guide.md" },
		mineFallback: null,
		path: "guide.md",
	} as unknown as GitMergeResultContent;
	const editParse = jest.fn().mockResolvedValue({ content: [{ type: "paragraph" }], type: "doc" });

	const result = await partitionArticleConflicts([input], catalog(), (_article, markdown) => editParse(markdown));

	expect(result).toEqual({ fallback: [], inline: [{ ...input, unresolvedCount: 1 }] });
});

test("leaves a file deleted here and edited there to the fallback", async () => {
	const input = {
		base: { oid: "base", path: "settings.yaml" },
		content: "",
		incoming: { oid: "incoming", path: "settings.yaml" },
		mineFallback: null,
		path: "settings.yaml",
	} as unknown as GitMergeResultContent;

	const result = await partitionArticleConflicts([input], catalog(null), jest.fn());

	expect(result).toEqual({ fallback: [input], inline: [] });
});
