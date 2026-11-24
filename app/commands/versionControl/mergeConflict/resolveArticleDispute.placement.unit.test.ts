import type FileProvider from "@core/FileProvider/model/FileProvider";
import Path from "@core/FileProvider/Path/Path";
import { ItemType } from "@core/FileStructue/Item/ItemType";
import ConflictManifestProvider from "@ext/git/core/GitConflict/ConflictManifestProvider";
import type { ArticleConflictRecord, ArticlePlacement } from "@ext/git/core/GitConflict/model/ArticleConflict";
import resolveArticleDispute from "./resolveArticleDispute";

const root = new Path("resolve-placement-test");

const memoryFileProvider = (files: Map<string, string>) =>
	({
		delete: async (file: Path) => void files.delete(file.value),
		exists: async (file: Path) =>
			files.has(file.value) || [...files.keys()].some((key) => key.startsWith(`${file.value}/`)),
		mkdir: async () => undefined,
		readdir: async () => [],
		move: async (from: Path, to: Path) => {
			files.set(to.value, files.get(from.value)!);
			files.delete(from.value);
		},
		read: async (file: Path) => {
			const content = files.get(file.value);
			if (content !== undefined) return content;
			throw Object.assign(new Error("not found"), { code: "NotFound" });
		},
		write: async (file: Path, content: string | Buffer) => void files.set(file.value, content.toString()),
	}) as unknown as FileProvider;

const placement = (name: string, extra: Partial<ArticlePlacement> = {}): ArticlePlacement => ({
	from: `guide/${name}`,
	group: "|mine|theirs|guide",
	incoming: `theirs/guide/${name}`,
	mine: `mine/guide/${name}`,
	...extra,
});

const record = (name: string, extra: Partial<ArticlePlacement> = {}): ArticleConflictRecord => ({
	base: { oid: `${name}-base`, path: `guide/${name}` },
	incoming: { oid: `${name}-incoming`, path: `theirs/guide/${name}` },
	incomingCommit: { authorEmail: "a@b.c", authorName: "Author", oid: "commit", timestamp: 1 },
	mineFallback: { oid: `${name}-mine`, path: `mine/guide/${name}` },
	operationId: "operation-1",
	path: `mine/guide/${name}`,
	placement: placement(name, extra),
	properties: [],
	unresolvedCount: 1,
});

const setup = async () => {
	const files = new Map([
		[`${root.value}/mine/guide/start.md`, "start"],
		[`${root.value}/mine/guide/next.md`, "next"],
		[`${root.value}/mine/guide/pic.png`, "png"],
	]);
	const fileProvider = memoryFileProvider(files);
	const manifest = new ConflictManifestProvider(root, fileProvider);
	await manifest.saveConflict(
		record("start.md", {
			companions: [{ from: "guide/pic.png", incoming: "theirs/guide/pic.png", mine: "mine/guide/pic.png" }],
		}),
	);
	// A text conflict still open in it keeps the operation going, so the records can be read afterwards.
	await manifest.saveConflict({ ...record("next.md"), unresolvedCount: 2 });

	const article = (path: string) => ({ ref: { path: new Path(path) }, type: ItemType.article });
	const update = jest.fn();
	const catalog = {
		deref: { update },
		findItemByItemPath: (path: Path) => article(path.value),
		getItemRefPath: (path: Path) => path,
		getPathname: async (item: { ref: { path: Path } }) => `/catalog/${item.ref.path.value}`,
		getRepositoryRelativePath: (ref: { path: Path }) => ref.path,
		repo: {
			conflictManifest: manifest,
			fileProvider,
			gvc: { add: jest.fn() },
			path: root,
			resetCachedStatus: jest.fn(),
			noteSettledByConflicts: jest.fn(),
		},
	};
	Reflect.set(resolveArticleDispute, "_app", { wm: { current: () => ({ getCatalog: async () => catalog }) } });

	return { files, manifest, update };
};

const call = (side: "mine" | "incoming") =>
	resolveArticleDispute.do({
		articlePath: new Path("mine/guide/start.md"),
		catalogName: "docs",
		ctx: {} as never,
		dispute: { kind: "placement" },
		side,
	});

describe("resolveArticleDispute: a placement", () => {
	test("moves every article of the folder and its files to the place taken, and follows the article", async () => {
		const { files, manifest, update } = await setup();

		const result = await call("incoming");

		expect([...files.keys()].filter((key) => !key.includes(".git")).sort()).toEqual(
			[
				`${root.value}/theirs/guide/next.md`,
				`${root.value}/theirs/guide/pic.png`,
				`${root.value}/theirs/guide/start.md`,
			].sort(),
		);
		const { files: records } = await manifest.read();
		expect(Object.keys(records).sort()).toEqual(["theirs/guide/next.md", "theirs/guide/start.md"]);
		expect(records["theirs/guide/start.md"].placement?.decided).toBe("incoming");
		expect(records["theirs/guide/start.md"].unresolvedCount).toBe(0);
		expect(update).toHaveBeenCalled();
		expect(result).toEqual({ deleted: false, redirectTo: "/catalog/theirs/guide/start.md" });
	});

	test("brings the folder back when the reader takes their own place again", async () => {
		const { files } = await setup();

		await call("incoming");
		await resolveArticleDispute.do({
			articlePath: new Path("theirs/guide/start.md"),
			catalogName: "docs",
			ctx: {} as never,
			dispute: { kind: "placement" },
			side: "mine",
		});

		expect(files.has(`${root.value}/mine/guide/start.md`)).toBe(true);
		expect(files.has(`${root.value}/mine/guide/pic.png`)).toBe(true);
		expect(files.has(`${root.value}/theirs/guide/start.md`)).toBe(false);
	});
});
