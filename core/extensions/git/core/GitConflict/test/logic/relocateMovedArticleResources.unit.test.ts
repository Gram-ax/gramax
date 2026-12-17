import type FileProvider from "@core/FileProvider/model/FileProvider";
import Path from "@core/FileProvider/Path/Path";
import type ConflictManifestProvider from "@ext/git/core/GitConflict/ConflictManifestProvider";
import relocateMovedArticleResources from "@ext/git/core/GitConflict/logic/relocateMovedArticleResources";
import type { ArticleConflictRecord } from "@ext/git/core/GitConflict/model/ArticleConflict";

const memoryFp = (initial: Record<string, string>) => {
	const files = new Map<string, string>(Object.entries(initial));
	const dirs = new Set<string>();
	for (const key of files.keys()) {
		let cur = new Path(key).parentDirectoryPath;
		while (cur.value) {
			dirs.add(cur.value);
			cur = cur.parentDirectoryPath;
		}
	}
	const fp = {
		exists: async (path: Path) => files.has(path.value) || dirs.has(path.value),
		mkdir: async (path: Path) => void dirs.add(path.value),
		move: async (from: Path, to: Path) => {
			files.set(to.value, files.get(from.value) ?? "");
			files.delete(from.value);
		},
		read: async (path: Path) => files.get(path.value) ?? "",
		readdir: async (dir: Path) => {
			const prefix = dir.value ? `${dir.value}/` : "";
			const names = new Set<string>();
			for (const filePath of files.keys()) {
				if (!filePath.startsWith(prefix)) continue;
				const rest = filePath.slice(prefix.length);
				if (rest && !rest.includes("/")) names.add(rest);
			}
			return [...names];
		},
	} as unknown as FileProvider;
	return { files, fp };
};

const collectMarkdownImages = async (markdown: string): Promise<Path[]> => {
	const matches = [...markdown.matchAll(/!\[[^\]]*\]\(([^)]+)\)/g)];
	return matches.map((m) => new Path(m[1]));
};

const makeRecord = (overrides: Partial<ArticleConflictRecord> = {}): ArticleConflictRecord => ({
	base: { oid: "base-oid", path: "dir/article.md" },
	incoming: { oid: "incoming-oid", path: "nested/dir/article.md" },
	incomingCommit: { authorEmail: "a@b.c", authorName: "Author", oid: "commit-oid", timestamp: 1 },
	mineFallback: { oid: "mine-oid", path: "dir/article.md" },
	operationId: "op-1",
	path: "nested/dir/article.md",
	properties: [],
	unresolvedCount: 1,
	...overrides,
});

const makeManifest = (snapshots: Record<string, string>) =>
	({
		readSnapshot: async (side: { oid: string }) =>
			side.oid in snapshots
				? { content: snapshots[side.oid], kind: "available" as const }
				: { kind: "unavailable" as const },
	}) as unknown as ConflictManifestProvider;

describe("relocateMovedArticleResources", () => {
	test("moves unreferenced local companion resources from old dir to new dir", async () => {
		const { files, fp } = memoryFp({
			"repo/dir/local.webp": "local-bytes",
			"repo/nested/dir/article.md": "conflicted",
		});
		const manifest = makeManifest({
			"mine-oid": "Text ![local](./local.webp)",
		});

		const relocated = await relocateMovedArticleResources({
			collectResources: collectMarkdownImages,
			fp,
			manifest,
			record: makeRecord(),
			repoPath: new Path("repo"),
		});

		expect(relocated).toEqual([{ from: "dir/local.webp", to: "nested/dir/local.webp" }]);
		expect(files.has("repo/dir/local.webp")).toBe(false);
		expect(files.get("repo/nested/dir/local.webp")).toBe("local-bytes");
	});

	test("keeps resources still referenced by another markdown file in old dir or already present in new dir", async () => {
		const { files, fp } = memoryFp({
			"repo/dir/already.webp": "old-copy",
			"repo/dir/other.md": "Sibling ![shared](./shared.webp)",
			"repo/dir/shared.webp": "shared-bytes",
			"repo/nested/dir/already.webp": "new-copy",
			"repo/nested/dir/article.md": "conflicted",
		});
		const manifest = makeManifest({
			"mine-oid": "![shared](./shared.webp) ![already](./already.webp)",
		});

		await relocateMovedArticleResources({
			collectResources: collectMarkdownImages,
			fp,
			manifest,
			record: makeRecord(),
			repoPath: new Path("repo"),
		});

		expect(files.get("repo/dir/shared.webp")).toBe("shared-bytes");
		expect(files.has("repo/nested/dir/shared.webp")).toBe(false);
		expect(files.get("repo/dir/already.webp")).toBe("old-copy");
		expect(files.get("repo/nested/dir/already.webp")).toBe("new-copy");
	});

	test("skips external URLs and parent directory escapes", async () => {
		const { files, fp } = memoryFp({
			"repo/nested/dir/article.md": "conflicted",
			"repo/outside.webp": "outside-bytes",
		});
		const manifest = makeManifest({
			"mine-oid": "![ext](https://example.com/a.webp) ![up](../outside.webp)",
		});

		await relocateMovedArticleResources({
			collectResources: collectMarkdownImages,
			fp,
			manifest,
			record: makeRecord(),
			repoPath: new Path("repo"),
		});

		expect(files.get("repo/outside.webp")).toBe("outside-bytes");
		expect(files.has("repo/nested/dir/outside.webp")).toBe(false);
	});

	test("does not move incoming resources when mine moved the article", async () => {
		const { files, fp } = memoryFp({
			"repo/dir/incoming-pic.webp": "incoming-bytes",
			"repo/nested/dir/article.md": "conflicted",
		});
		const manifest = makeManifest({
			"incoming-oid": "![inc](./incoming-pic.webp)",
		});

		await relocateMovedArticleResources({
			collectResources: collectMarkdownImages,
			fp,
			manifest,
			record: makeRecord({
				incoming: { oid: "incoming-oid", path: "dir/article.md" },
				mineFallback: { oid: "mine-oid", path: "nested/dir/article.md" },
			}),
			repoPath: new Path("repo"),
		});

		expect(files.get("repo/dir/incoming-pic.webp")).toBe("incoming-bytes");
		expect(files.has("repo/nested/dir/incoming-pic.webp")).toBe(false);
	});

	test("rethrows unexpected readdir errors instead of moving shared resources", async () => {
		const { files, fp } = memoryFp({
			"repo/dir/shared.webp": "shared-bytes",
			"repo/nested/dir/article.md": "conflicted",
		});
		fp.readdir = jest.fn(async () => {
			throw new Error("permission denied");
		});
		const manifest = makeManifest({
			"mine-oid": "![shared](./shared.webp)",
		});

		await expect(
			relocateMovedArticleResources({
				collectResources: collectMarkdownImages,
				fp,
				manifest,
				record: makeRecord(),
				repoPath: new Path("repo"),
			}),
		).rejects.toThrow("permission denied");

		expect(files.get("repo/dir/shared.webp")).toBe("shared-bytes");
		expect(files.has("repo/nested/dir/shared.webp")).toBe(false);
	});
});
