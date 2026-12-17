import Path from "@core/FileProvider/Path/Path";
import type { ItemRef } from "@core/FileStructue/Item/ItemRef";
import DbDiagram from "@core-ui/DbDiagram";
import DefaultError from "@ext/errorHandlers/logic/DefaultError";
import SilentError from "@ext/errorHandlers/silent/SilentError";
import type MarkdownParser from "@ext/markdown/core/Parser/Parser";
import { TableDB } from "@ext/tableDB/table";
import type WorkspaceManager from "@ext/workspace/WorkspaceManager";

const createTableDb = (files: Record<string, string>) => {
	const fp = {
		read: async (path: Path) => {
			if (!(path.value in files)) throw new Error(`ENOENT: ${path.value}`);
			return files[path.value];
		},
		exists: async (path: Path) => path.value in files,
		getItemRef: (path: Path) => ({ storageId: "local", path }),
	};
	const tables = new TableDB({ parse: jest.fn() } as unknown as MarkdownParser);
	tables.mountWorkspaceManager({
		current: () => ({ getFileProvider: () => fp }),
		onCatalogChange: () => undefined,
	} as unknown as WorkspaceManager);
	return { tables, fp };
};

const ref = (path: string): ItemRef => ({ storageId: "local", path: new Path(path) }) as ItemRef;

describe("TableDB.readDiagram", () => {
	test.each<[string, string]>([
		["empty file", ""],
		["whitespace only", "   \n\t\n"],
		["comment-only YAML", "# comment\n"],
		["explicit YAML null", "null\n"],
		["scalar string", "hello\n"],
		["scalar number", "42\n"],
		["YAML sequence", "- orders\n"],
		["YAML date", "2026-12-01\n"],
		["invalid YAML syntax", ":\n  [\n"],
		["non-diagram YAML without schema", "title: Docs\nlanguage: ru\n"],
		["non-string schema", "schema: 123\ntables:\n  orders:\n"],
		["blank schema", "schema: '   '\ntables:\n  orders:\n"],
		["non-object tables", "schema: ./s.yaml\ntables: invalid\n"],
		["non-object table map entry", "schema: ./s.yaml\ntables:\n  orders: 123\n"],
		["null table array entry", "schema: ./s.yaml\ntables:\n  - null\n"],
		["non-object table links", "schema: ./s.yaml\ntables:\n  orders:\n    links: bad\n"],
		["non-object link map entry", "schema: ./s.yaml\ntables:\n  orders:\n    links:\n      user_id: null\n"],
	])("returns null for %s instead of throwing TypeError", async (_label, yamlContent) => {
		const { tables } = createTableDb({ "cat/diagram.yaml": yamlContent });

		await expect(tables.readDiagram(ref("cat/diagram.yaml"))).resolves.toBeNull();
	});

	test("DbDiagram.addDiagram rejects with SilentError on an empty diagram YAML", async () => {
		const { tables, fp } = createTableDb({ "cat/empty.yaml": "" });
		const diagram = new DbDiagram(tables, fp as never);

		const caught = await diagram.addDiagram(ref("cat/empty.yaml"), "", "en", new Path("cat")).catch((e) => e);

		expect(caught).toBeInstanceOf(SilentError);
		expect(caught).toBeInstanceOf(DefaultError);
	});

	test("normalizes object-map tables, empty table entries, and object-map links", async () => {
		const { tables } = createTableDb({
			"cat/diagram.yaml": [
				"schema: ./schema.yaml",
				"tables:",
				"  orders:",
				"    position: 10,20",
				"    links:",
				"      user_id:",
				"        path: '0,10'",
				"  users:",
			].join("\n"),
		});

		await expect(tables.readDiagram(ref("cat/diagram.yaml"))).resolves.toEqual({
			schema: "./schema.yaml",
			tables: [
				{
					name: "orders",
					position: "10,20",
					links: [{ field: "user_id", path: "0,10" }],
				},
				{
					name: "users",
					links: [],
				},
			],
		});
	});

	test("preserves array-format tables with array links or omitted links", async () => {
		const { tables } = createTableDb({
			"cat/diagram.yaml": [
				"schema: ./schema.yaml",
				"tables:",
				"  - name: orders",
				"    position: 0,0",
				"    links:",
				"      - field: user_id",
				"        path: '10,0'",
				"  - name: users",
			].join("\n"),
		});

		await expect(tables.readDiagram(ref("cat/diagram.yaml"))).resolves.toEqual({
			schema: "./schema.yaml",
			tables: [
				{
					name: "orders",
					position: "0,0",
					links: [{ field: "user_id", path: "10,0" }],
				},
				{
					name: "users",
					links: [],
				},
			],
		});
	});

	test("returns empty tables list when tables field is omitted", async () => {
		const { tables } = createTableDb({ "cat/diagram.yaml": "schema: ./schema.yaml\n" });

		await expect(tables.readDiagram(ref("cat/diagram.yaml"))).resolves.toEqual({
			schema: "./schema.yaml",
			tables: [],
		});
	});
});
