import type { ToolExecutionContext } from "../tool";
import { CatalogItemLookup } from "../utils/catalogPaths";
import { CatalogPropertiesDocument } from "../utils/catalogProperties";
import { runWriteCatalogItem } from "./writeCatalogItem";

const write = (input: { headingId?: string; itemPath?: string }, catalog: unknown = { props: {} }) =>
	runWriteCatalogItem({
		input: { catalogName: "docs", itemPath: "@properties", content: "---\nproperties: []\n---\n", ...input },
		app: { wm: { current: () => ({ getCatalog: async () => catalog }) } },
	} as unknown as ToolExecutionContext);

describe("runWriteCatalogItem @properties", () => {
	let save: jest.SpyInstance;

	beforeEach(() => {
		save = jest.spyOn(CatalogPropertiesDocument, "write").mockResolvedValue({});
	});

	afterEach(() => jest.restoreAllMocks());

	test("saves the properties document", async () => {
		expect(await write({})).toMatchObject({ ok: true, data: { itemPath: "@properties" }, refreshPage: true });
		expect(save).toHaveBeenCalled();
	});

	test("rejects a headingId, since the document has no headings", async () => {
		expect(await write({ headingId: "intro" })).toMatchObject({ ok: false });
		expect(save).not.toHaveBeenCalled();
	});

	test("fails on an unknown catalog", async () => {
		expect(await write({}, null)).toEqual({ ok: false, error: "Catalog not found", data: undefined });
		expect(save).not.toHaveBeenCalled();
	});
});

describe("runWriteCatalogItem on a missing article", () => {
	afterEach(() => jest.restoreAllMocks());

	test("names the path it was given, so a letter in another alphabet can be seen", async () => {
		jest.spyOn(CatalogItemLookup, "resolve").mockResolvedValue(null);

		expect(await write({ itemPath: "novyy-zapуск/novyy" })).toEqual({
			ok: false,
			error: "Item not found: novyy-zapуск/novyy",
			data: undefined,
		});
	});
});
