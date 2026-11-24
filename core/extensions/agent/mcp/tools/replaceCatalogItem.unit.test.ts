import { type Property, PropertyTypes } from "@ext/properties/models";
import type { ToolExecutionContext } from "../tool";
import { CatalogPropertiesDocument } from "../utils/catalogProperties";
import { runReplaceCatalogItem } from "./replaceCatalogItem";

const state: Property = { id: "State", name: "Статус", type: PropertyTypes.enum, values: ["open", "done"] };
const docs: Property = { id: "Docs", name: "Docs", type: PropertyTypes.flag };

const replace = (
	input: { oldContent: string; newContent: string; replaceAll?: boolean },
	catalog: unknown = { props: { properties: [state, docs] } },
) => {
	const context = {
		input: { catalogName: "docs", itemPath: "@properties", replaceAll: false, ...input },
		app: { wm: { current: () => ({ getCatalog: async () => catalog }) } },
	} as unknown as ToolExecutionContext;
	return runReplaceCatalogItem(context);
};

describe("runReplaceCatalogItem @properties", () => {
	let write: jest.SpyInstance;

	beforeEach(() => {
		write = jest.spyOn(CatalogPropertiesDocument, "write").mockResolvedValue({});
	});

	afterEach(() => jest.restoreAllMocks());

	test("saves the document with the replaced text", async () => {
		const result = await replace({ oldContent: "name: Статус", newContent: "name: Состояние" });

		expect(result).toMatchObject({ ok: true, data: { replacedCount: 1 }, refreshPage: true });
		expect(write.mock.calls[0][3]).toContain("name: Состояние");
	});

	test("fails when the text is not in the document", async () => {
		const result = await replace({ oldContent: "name: Missing", newContent: "name: X" });

		expect(result).toMatchObject({ ok: false, error: "oldContent not found in document." });
		expect(write).not.toHaveBeenCalled();
	});

	test("asks for replaceAll when the text occurs more than once", async () => {
		const result = await replace({ oldContent: "type: ", newContent: "type:  " });

		expect(result).toMatchObject({ ok: false, error: expect.stringContaining("multiple occurrences (2)") });
		expect(write).not.toHaveBeenCalled();
	});

	test("replaces every occurrence with replaceAll", async () => {
		const result = await replace({ oldContent: "name: ", newContent: "name:  ", replaceAll: true });

		expect(result).toMatchObject({ ok: true, data: { replacedCount: 2 } });
	});

	test("fails on an unknown catalog", async () => {
		const result = await replace({ oldContent: "name: Статус", newContent: "name: X" }, null);

		expect(result).toEqual({ ok: false, error: "Catalog not found", data: undefined });
	});
});
