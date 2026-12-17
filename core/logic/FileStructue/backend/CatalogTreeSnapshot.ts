import { askCatalogsDb, type CatalogsDbRequest, type CatalogsDbResult } from "@core/CatalogsDb/CatalogsDb";
import type {
	ArticleNodeDto,
	CatalogTreeDto,
	CategoryNodeDto,
	NodeDto,
} from "@core/FileStructue/backend/FileStructureBackend";

/**
 * Bump when the scan changes what a node carries (`crates/core/src/scan/catalog`): trees stored in
 * the old format are then read from the files again.
 */
const FORMAT = 4;

/** What tells a stored tree that is still true from a stale one. */
export type CatalogChangeSource = {
	/**
	 * A journal of writes covers this catalog: a stored tree is current as it is, without a look at the files. Where it
	 * does not, the scan lists the files and reads again each one whose signature is not the stored one.
	 */
	journals(path: string): boolean;
	/** Reads and saves the stored trees. */
	request: (request: Extract<CatalogsDbRequest, { kind: "read-tree" | "save-tree" }>) => Promise<CatalogsDbResult>;
	/** Keeps writers out while one tree is read, scanned and saved. */
	withoutWriters<T>(run: () => Promise<T>): Promise<T>;
};

/**
 * Desktop and portal: no journal, the signatures tell. The search worker that keeps the trees may be busy with an index
 * pass, so a scan never waits for it: the trees are read in one request once the worker is open and kept here, and a
 * save goes to the worker without waiting. A tree older than the files only costs reads: every node is checked by its
 * signature.
 */
export const createSignatureSource = (): CatalogChangeSource => {
	let trees: Map<string, string> | undefined;
	let loading = false;
	const load = () => {
		if (loading) return;
		loading = true;
		void askCatalogsDb({ kind: "read-trees", ifOpen: true }).then((result) => {
			if (result && typeof result === "object" && "trees" in result)
				trees = new Map(Object.entries(result.trees));
			loading = false;
		});
	};
	return {
		journals: () => false,
		request: async (request) => {
			if (request.kind === "read-tree") {
				if (trees) return { treeJson: trees.get(request.key) ?? null };
				load();
				return undefined;
			}
			for (const key of [request.key, request.alias]) if (key) trees?.set(key, request.treeJson);
			void askCatalogsDb({ ...request, ifOpen: true });
			return undefined;
		},
		withoutWriters: (run) => run(),
	};
};

let source = createSignatureSource();

export const setCatalogChangeSource = (changes: CatalogChangeSource) => {
	source = changes;
};

/** A node the scan did not read: the file still has the signature of the stored tree, and so its frontmatter. */
type Unread = { unchanged?: true };
type ScannedNode =
	| (ArticleNodeDto & Unread)
	| (Omit<CategoryNodeDto, "children"> & Unread & { children: ScannedNode[] });
export type ScannedTree = Omit<CatalogTreeDto, "children"> & { children: ScannedNode[] };

/** Runs the scan with the stored tree of the catalog: only files that changed since it was saved are read. */
export const scanWithSnapshot = (
	path: string,
	docrootRel: string | null,
	opts: object,
	scan: (knownSignatures: Record<string, string>) => Promise<ScannedTree>,
): Promise<CatalogTreeDto> => {
	const keyOf = (docrootRel: string | null) => JSON.stringify([FORMAT, path, docrootRel, opts]);
	const key = keyOf(docrootRel);
	const journal = source.journals(path);
	return source.withoutWriters(async () => {
		const read = await source.request({ kind: "read-tree", key });
		const known = read && typeof read === "object" && "treeJson" in read ? read : undefined;
		const stored = known?.treeJson ? parseStored(known.treeJson) : null;
		const revision = journal ? known?.revision : undefined;
		if (journal && stored) return { ...stored, revision };

		const scanned = await scanTwiceIfIncomplete(() => scan(signaturesOf(stored?.children ?? [])));
		const tree = restoreUnchanged(scanned, stored?.children ?? []);
		// An incomplete tree is shown as it was read, but never kept: the next open reads the files again.
		if (tree.complete === false || !known || isSameTree(scanned, stored)) return { ...tree, revision };
		const alias = !docrootRel && tree.docrootRel ? keyOf(tree.docrootRel) : undefined;
		await source.request({ kind: "save-tree", key, path, treeJson: JSON.stringify(tree), alias });
		return { ...tree, revision };
	});
};

// A row cut short, as by a crash during its write, is a tree not stored: the files are read again.
const parseStored = (treeJson: string): CatalogTreeDto | null => {
	try {
		return JSON.parse(treeJson) as CatalogTreeDto;
	} catch (error) {
		if (error instanceof SyntaxError) return null;
		throw error;
	}
};

const scanTwiceIfIncomplete = async (scan: () => Promise<ScannedTree>): Promise<ScannedTree> => {
	const tree = await scan();
	return tree.complete === false ? await scan() : tree;
};

const signaturesOf = (nodes: NodeDto[], into: Record<string, string> = {}): Record<string, string> => {
	for (const node of nodes) {
		if (node.signature) into[node.relPath] = node.signature;
		if (node.kind === "category") signaturesOf(node.children, into);
	}
	return into;
};

const restoreUnchanged = (scanned: ScannedTree, stored: NodeDto[]): CatalogTreeDto => {
	const before = new Map<string, NodeDto>();
	const index = (nodes: NodeDto[]) => {
		for (const node of nodes) {
			before.set(node.relPath, node);
			if (node.kind === "category") index(node.children);
		}
	};
	const restore = ({ unchanged, ...node }: ScannedNode): NodeDto => {
		const read = unchanged
			? { frontMatter: before.get(node.relPath).frontMatter, parseError: before.get(node.relPath).parseError }
			: {};
		if (node.kind === "article")
			return { ...node, ...(read as Pick<ArticleNodeDto, "frontMatter" | "parseError">) };
		return {
			...node,
			...(read as Pick<CategoryNodeDto, "frontMatter" | "parseError">),
			children: node.children.map(restore),
		};
	};
	index(stored);
	return { ...scanned, children: scanned.children.map(restore) };
};

/** Every file kept its signature and none came or went: the stored tree needs no new copy. */
const isSameTree = (scanned: ScannedTree, stored: CatalogTreeDto | null): boolean => {
	if (!stored || scanned.docrootRel !== stored.docrootRel) return false;
	if (JSON.stringify(scanned.catalogProps) !== JSON.stringify(stored.catalogProps)) return false;
	const sameNodes = (a: ScannedNode[], b: NodeDto[]): boolean =>
		a.length === b.length &&
		a.every((node, i) => {
			const other = b[i];
			if (node.relPath !== other.relPath || node.kind !== other.kind) return false;
			if (JSON.stringify(node.commentsFile ?? null) !== JSON.stringify(other.commentsFile ?? null)) return false;
			if (node.kind === "article") return node.unchanged === true;
			if (other.kind !== "category" || node.hasIndex !== other.hasIndex) return false;
			// A section without an index has no file of its own to sign: only its children can change.
			return (!node.hasIndex || node.unchanged === true) && sameNodes(node.children, other.children);
		});
	return sameNodes(scanned.children, stored.children);
};
