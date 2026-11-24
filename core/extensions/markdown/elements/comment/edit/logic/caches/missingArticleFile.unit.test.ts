import { createEventEmitter, type Event } from "@core/Event/EventEmitter";
import IoError from "@core/FileProvider/DiskFileProvider/DFPIOError";
import type FileProvider from "@core/FileProvider/model/FileProvider";
import Path from "@core/FileProvider/Path/Path";
import type { Article } from "@core/FileStructue/Article/Article";
import type { Catalog } from "@core/FileStructue/Catalog/Catalog";
import type CatalogEvents from "@core/FileStructue/Catalog/CatalogEvents";
import type FileStructure from "@core/FileStructue/FileStructure";
import type CommentProvider from "@ext/markdown/elements/comment/edit/logic/CommentProvider";
import CommentsCountCache from "./CommentsCountCache";
import { CommentsSearchCache } from "./CommentsSearchCache";

type FileStructureCreateEvent = Event<"before-item-create", { mutableItem: { item: unknown } }>;

const GONE = "notes/gone.md";

const notFound = () =>
	new IoError({
		name: "IO (gx-fs / read_file)",
		code: "NotFound",
		message: "NotFound: No such file or directory (os error 2)",
	});

const createDependencies = () => {
	const written: Record<string, string> = {};
	const catalogEvents = createEventEmitter<CatalogEvents>();
	const article = {
		ref: { path: new Path(GONE) },
		getContent: async () => {
			throw notFound();
		},
	} as unknown as Article;

	const catalog = {
		name: "notes",
		events: catalogEvents,
		findItemByItemPath: () => article,
	} as unknown as Catalog;

	const fp = {
		rootPath: new Path("/workspace"),
		exists: jest.fn(async () => false),
		read: jest.fn(async () => ""),
		write: jest.fn(async (path: Path, content: string) => {
			written[path.value] = content;
		}),
		delete: jest.fn(async () => undefined),
	} as unknown as FileProvider;

	const fs = { events: createEventEmitter<FileStructureCreateEvent>() } as unknown as FileStructure;
	const commentProvider = { getFilePath: () => new Path("notes/gone.comments.yaml") } as unknown as CommentProvider;

	return { catalog, commentProvider, fp, fs, written };
};

describe("an article whose file is gone", () => {
	test("does not break the count cache update", async () => {
		const deps = createDependencies();
		const cache = new CommentsCountCache(deps.fp, deps.fs, deps.catalog, deps.commentProvider);

		await cache.updateCatalog({ [GONE]: new Map() });

		expect(Object.values(deps.written)).toEqual(["{}"]);
	});

	test("does not break the search cache update", async () => {
		const deps = createDependencies();
		const cache = new CommentsSearchCache(deps.fp, deps.fs, deps.catalog, deps.commentProvider);

		await cache.updateCatalog({ [GONE]: new Map() });

		expect(Object.values(deps.written)).toEqual(["{}"]);
	});
});
