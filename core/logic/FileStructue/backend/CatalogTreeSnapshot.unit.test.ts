import { type CatalogsDbRequest, type CatalogsDbResult, mountCatalogsDb } from "@core/CatalogsDb/CatalogsDb";
import {
	type CatalogChangeSource,
	createSignatureSource,
	type ScannedTree,
	scanWithSnapshot,
	setCatalogChangeSource,
} from "@core/FileStructue/backend/CatalogTreeSnapshot";
import type { CatalogTreeDto } from "@core/FileStructue/backend/FileStructureBackend";

const stored: CatalogTreeDto = {
	docrootRel: ".doc-root.yaml",
	catalogProps: { title: "Catalog" },
	children: [
		{ kind: "article", relPath: "a.md", frontMatter: { title: "A" }, parseError: null, signature: "sa" },
		{
			kind: "category",
			relPath: "s/_index.md",
			directory: "s",
			hasIndex: true,
			frontMatter: { title: "S" },
			parseError: null,
			signature: "ss",
			children: [
				{ kind: "article", relPath: "s/b.md", frontMatter: {}, parseError: "bad yaml", signature: "sb" },
				{ kind: "article", relPath: "s/c.md", frontMatter: { title: "C" }, parseError: null },
			],
		},
	],
	complete: true,
};

/** What the Rust scan answers when it was given the stored signatures and only `s/c.md` changed. */
const scannedAfterOneChange: ScannedTree = {
	docrootRel: ".doc-root.yaml",
	catalogProps: { title: "Catalog" },
	children: [
		{ kind: "article", relPath: "a.md", parseError: null, signature: "sa", unchanged: true } as never,
		{
			kind: "category",
			relPath: "s/_index.md",
			directory: "s",
			hasIndex: true,
			parseError: null,
			signature: "ss",
			unchanged: true,
			children: [
				{ kind: "article", relPath: "s/b.md", parseError: null, signature: "sb", unchanged: true } as never,
				{ kind: "article", relPath: "s/c.md", frontMatter: { title: "C2" }, parseError: null },
			],
		} as never,
	],
	complete: true,
};

let rows: Map<string, string>;
let requests: CatalogsDbRequest[];

const db = async (request: CatalogsDbRequest): Promise<CatalogsDbResult> => {
	requests.push(request);
	if (request.kind === "read-tree") return { treeJson: rows.get(request.key) ?? null, revision: 4 };
	if (request.kind === "read-trees") return { trees: Object.fromEntries(rows) };
	if (request.kind === "save-tree")
		for (const key of [request.key, request.alias].filter(Boolean)) rows.set(key, request.treeJson);
	return true;
};

const firstKey = () => (requests.find(({ kind }) => kind === "save-tree") as { key: string }).key;
const settled = () => new Promise((resolve) => setTimeout(resolve));

/** The source the desktop and the portal get, with its stored trees already read from an open database. */
const openSignatureSource = async () => {
	const source = createSignatureSource();
	setCatalogChangeSource(source);
	await source.request({ kind: "read-tree", key: "" });
	await settled();
	requests = [];
};
const saves = () => requests.filter(({ kind }) => kind === "save-tree");

beforeEach(async () => {
	rows = new Map();
	requests = [];
	mountCatalogsDb(db);
	await openSignatureSource();
});

describe("A catalog tree checked by the files' signatures", () => {
	test("is scanned in full and stored when there is no stored tree", async () => {
		const scan = jest.fn(async () => stored as ScannedTree);

		const tree = await scanWithSnapshot("/ws/cat", null, {}, scan);

		expect(scan).toHaveBeenCalledWith({});
		expect(tree).toEqual({ ...stored, revision: undefined });
		expect(JSON.parse(rows.get(firstKey()))).toEqual(stored);
	});

	test("gives the scan the stored signatures and takes the frontmatter of unchanged files from the store", async () => {
		await scanWithSnapshot("/ws/cat", null, {}, async () => stored as ScannedTree);
		const scan = jest.fn(async () => scannedAfterOneChange);

		const tree = await scanWithSnapshot("/ws/cat", null, {}, scan);

		expect(scan).toHaveBeenCalledWith({ "a.md": "sa", "s/_index.md": "ss", "s/b.md": "sb" });
		const expected = structuredClone(stored);
		if (expected.children[1].kind === "category")
			expected.children[1].children[1] = { ...expected.children[1].children[1], frontMatter: { title: "C2" } };
		expect(tree).toEqual({ ...expected, revision: undefined });
		expect(JSON.parse(rows.get(firstKey()))).toEqual(expected);
	});

	test("is not written again when every file kept its signature", async () => {
		const allSigned = structuredClone(stored);
		if (allSigned.children[1].kind === "category") allSigned.children[1].children.pop();
		await scanWithSnapshot("/ws/cat", null, {}, async () => allSigned as ScannedTree);
		const unchanged = structuredClone(scannedAfterOneChange);
		if (unchanged.children[1].kind === "category") unchanged.children[1].children.pop();

		const tree = await scanWithSnapshot("/ws/cat", null, {}, async () => unchanged);

		expect(tree.children).toEqual(allSigned.children);
		expect(saves()).toHaveLength(1);
	});

	test("is written again when a comments file came beside an article that kept its signature", async () => {
		const allSigned = structuredClone(stored);
		if (allSigned.children[1].kind === "category") allSigned.children[1].children.pop();
		await scanWithSnapshot("/ws/cat", null, {}, async () => allSigned as ScannedTree);
		const commented = structuredClone(scannedAfterOneChange);
		if (commented.children[1].kind === "category") commented.children[1].children.pop();
		commented.children[0] = { ...commented.children[0], commentsFile: { signature: "ca" } } as never;

		const tree = await scanWithSnapshot("/ws/cat", null, {}, async () => commented);

		expect(tree.children[0]).toMatchObject({ relPath: "a.md", commentsFile: { signature: "ca" } });
		expect(saves()).toHaveLength(2);
	});

	test("is not waited for: a scan before the stored trees are read goes without them", async () => {
		await scanWithSnapshot("/ws/cat", null, {}, async () => stored as ScannedTree);
		setCatalogChangeSource(createSignatureSource());
		requests = [];
		const scan = jest.fn(async () => stored as ScannedTree);

		await scanWithSnapshot("/ws/cat", null, {}, scan);

		expect(scan).toHaveBeenCalledWith({});
		expect(requests).toEqual([{ kind: "read-trees", ifOpen: true }]);
	});

	test("asks only a database that is already open, so a scan never waits for the worker to start", async () => {
		setCatalogChangeSource(createSignatureSource());
		await scanWithSnapshot("/ws/cat", null, {}, async () => stored as ScannedTree);
		await settled();
		await scanWithSnapshot("/ws/other", null, {}, async () => stored as ScannedTree);

		expect(requests.map(({ kind }) => kind)).toEqual(["read-trees", "save-tree"]);
		expect(requests.every((request) => "ifOpen" in request && request.ifOpen)).toBe(true);
	});

	test("that misses some files twice is shown as read and not kept", async () => {
		const scan = jest.fn(async () => ({ ...stored, complete: false }) as ScannedTree);

		const tree = await scanWithSnapshot("/ws/cat", null, {}, scan);

		expect(scan).toHaveBeenCalledTimes(2);
		expect(tree.complete).toBe(false);
		expect(saves()).toEqual([]);
	});

	test("is scanned in full and stored anew when its stored row is cut short", async () => {
		await scanWithSnapshot("/ws/cat", null, {}, async () => stored as ScannedTree);
		rows.set(firstKey(), '{"docrootRel": ".doc-root');
		await openSignatureSource();
		const scan = jest.fn(async () => stored as ScannedTree);

		const tree = await scanWithSnapshot("/ws/cat", null, {}, scan);

		expect(scan).toHaveBeenCalledWith({});
		expect(tree.children).toEqual(stored.children);
		expect(JSON.parse(rows.get(firstKey()))).toEqual(stored);
	});

	test("is not stored where there is no database", async () => {
		mountCatalogsDb(async () => undefined);
		setCatalogChangeSource(createSignatureSource());

		const tree = await scanWithSnapshot("/ws/cat", null, {}, async () => stored as ScannedTree);

		expect(tree.children).toEqual(stored.children);
		expect(rows.size).toBe(0);
	});
});

describe("A catalog tree a journal of writes covers", () => {
	const journal: CatalogChangeSource = {
		journals: (path) => path.startsWith("/mnt/docs"),
		request: db,
		withoutWriters: (run) => run(),
	};

	beforeEach(() => setCatalogChangeSource(journal));

	test("is returned as stored, with the journal's revision, and the files are not scanned", async () => {
		await scanWithSnapshot("/mnt/docs/cat", null, {}, async () => stored as ScannedTree);
		const scan = jest.fn(async () => stored as ScannedTree);

		const tree = await scanWithSnapshot("/mnt/docs/cat", null, {}, scan);

		expect(scan).not.toHaveBeenCalled();
		expect(tree).toEqual({ ...stored, revision: 4 });
	});

	test("is stored under the doc root the scan found, too", async () => {
		await scanWithSnapshot("/mnt/docs/cat", null, {}, async () => stored as ScannedTree);

		const [save] = saves() as Extract<CatalogsDbRequest, { kind: "save-tree" }>[];
		expect(save.alias).toBeDefined();
		expect(rows.get(save.alias)).toBe(rows.get(save.key));
	});
});
