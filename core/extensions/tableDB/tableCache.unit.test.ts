import { type CatalogsDbCall, mountCatalogsDb } from "@core/CatalogsDb/CatalogsDb";
import Path from "@core/FileProvider/Path/Path";
import type { ItemRef } from "@core/FileStructue/Item/ItemRef";
import type MarkdownParser from "@ext/markdown/core/Parser/Parser";
import { TableDB } from "@ext/tableDB/table";
import type WorkspaceManager from "@ext/workspace/WorkspaceManager";

const variables: Record<string, string> = {};

// As the real `env`: a variable that is not set reads as "".
jest.mock("@app/resolveModule/env", () => ({
	...jest.requireActual("@app/resolveModule/env"),
	env: (name: string) => variables[name] ?? "",
}));

const SCHEMA =
	"Contract:\n  title: Contract\n  description: The contract table\n  fields:\n    ID:\n      sqlType: int\n";
const ref = { storageId: "", path: new Path("schema.yaml") } as ItemRef;

const storage = new Map<string, string>();
mountCatalogsDb((async (request) => {
	if (request.kind === "read-cache") return { cacheValue: storage.get(request.cacheKey) ?? null };
	if (request.kind === "save-cache") return storage.set(request.cacheKey, request.cacheValue) && true;
	return undefined;
}) as CatalogsDbCall);

/** A process of one release: a fresh reader whose parses of Markdown are counted. */
const release = (version: string) => {
	variables.BUILD_VERSION = version;
	const parse = jest.fn(async (text: string) => ({ renderTree: text }));
	const tables = new TableDB({ parse } as unknown as MarkdownParser);
	tables.mountWorkspaceManager({
		current: () => ({ getFileProvider: () => ({ read: async () => SCHEMA }), path: () => "/ws" }),
		onCatalogChange: () => undefined,
	} as unknown as WorkspaceManager);
	return { tables, parse };
};

describe("Tables of a schema kept between processes", () => {
	beforeEach(() => storage.clear());

	test("are taken again by the next process of the same release, without a parse", async () => {
		await release("2026.11.1").tables.getTables(ref);
		const again = release("2026.11.1");

		await again.tables.getTables(ref);

		expect(again.parse).not.toHaveBeenCalled();
	});

	test("are parsed again by a new release, which may render them otherwise", async () => {
		await release("2026.11.1").tables.getTables(ref);
		const next = release("2026.11.2");

		await next.tables.getTables(ref);

		expect(next.parse).toHaveBeenCalled();
	});
});
