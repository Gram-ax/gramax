import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { type CommandTree, createCommands } from "@app/commands";
import getApp from "@app/node/app";
import TestContext from "@app/test/TestContext";
import type Application from "@app/types/Application";
import Permission from "@ext/security/logic/Permission/Permission";
import User from "@ext/security/logic/User/User";
import { ExportFormat } from "@ext/wordExport/components/ItemExport";

const md = (title: string, body = "", extra = "") => `---\ntitle: ${title}\n${extra}---\n\n${body}\n`;

const DIAGRAM = "schema: ./schema.yaml\ntables:\n  orders: {}\n";

const FILES: Record<string, string> = {
	"docs/.doc-root.yaml": "title: Docs\n",
	"docs/open/_index.md": md("Open", "", "private:\n  - readers\n"),
	"docs/open/page.md": md(
		"Page",
		"Open text\n\n[db-diagram:./diagram.yaml]\n\n[openapi:./spec.yaml]\n\n[Secret](../closed/secret.md)",
	),
	"docs/open/spec.yaml": "openapi: 3.0.0\n",
	"docs/open/diagram.yaml": DIAGRAM,
	"docs/open/schema.yaml": "orders:\n  title: Open orders\n  fields:\n    id: {}\n",
	"docs/open/unshown.yaml": DIAGRAM,
	"docs/closed/_index.md": md("Closed", "", "private:\n  - writers\n"),
	"docs/closed/secret.md": md("Secret", "Closed text\n\n[db-diagram:./diagram.yaml]\n\n[openapi:./spec.yaml]"),
	"docs/closed/spec.yaml": "openapi: 3.0.0\n",
	"docs/closed/diagram.yaml": DIAGRAM,
	"docs/closed/schema.yaml": "orders:\n  title: Closed orders\n  fields:\n    id: {}\n",
	"other/.doc-root.yaml": "title: Other\n",
	"other/diagram.yaml": DIAGRAM,
	"other/schema.yaml": "orders:\n  title: Orders of another catalog\n  fields:\n    id: {}\n",
};

class PortalUser extends User {
	override get type() {
		return "enterprise" as const;
	}
}

const userWith = (permissions: Record<string, Permission> = {}) => {
	const user = new PortalUser();
	for (const [catalog, permission] of Object.entries(permissions)) user.addCatalogPermission(catalog, permission);
	return new TestContext({ user });
};

/** Reads the section `open` of `docs` only. */
const sectionReader = () => userWith({ docs: new Permission(["readers"]) });

let root: string;
let commands: CommandTree;
let app: Application;

const exportWord = async (ctx: TestContext, itemPath: string, isCategory = false) => {
	const word = commands.word.getAsWordDocument;
	return word.do(word.params(ctx, { catalogName: "docs", itemPath, isCategory: String(isCategory) }, undefined));
};

const unsupportedElements = async (ctx: TestContext, itemPath: string) => {
	const getErrorElements = commands.word.getErrorElements;
	const query = { catalogName: "docs", itemPath, isCategory: "false", exportFormat: ExportFormat.docx };
	return getErrorElements.do(getErrorElements.params(ctx, query, undefined));
};

describe("Portal reader rights of the export and diagram commands", () => {
	beforeAll(async () => {
		root = mkdtempSync(join(tmpdir(), "gx-portal-reader-rights-"));
		for (const [path, content] of Object.entries(FILES)) {
			mkdirSync(dirname(join(root, path)), { recursive: true });
			writeFileSync(join(root, path), content);
		}
		delete global.app;
		delete global.commands;
		delete global.config;
		delete process.env.GES_URL;
		process.env.ROOT_PATH = root;
		app = await getApp();
		commands = createCommands(app);
	});

	afterAll(() => {
		rmSync(root, { recursive: true, force: true });
	});

	describe("word", () => {
		test("exports an article the reader can read", async () => {
			expect((await exportWord(sectionReader(), "docs/open/page.md")).length).toBeGreaterThan(0);
		});

		test("exports a section the reader can read", async () => {
			expect((await exportWord(sectionReader(), "docs/open/_index.md", true)).length).toBeGreaterThan(0);
		});

		test("does not export an article of a section the reader cannot read", async () => {
			await expect(exportWord(sectionReader(), "docs/closed/secret.md")).rejects.toThrow("item not found");
		});

		test("does not export a section the reader cannot read", async () => {
			await expect(exportWord(sectionReader(), "docs/closed/_index.md", true)).rejects.toThrow("item not found");
		});

		test("exports the catalog to a reader of one section", async () => {
			expect((await exportWord(sectionReader(), "")).length).toBeGreaterThan(0);
		});
	});

	describe("word/getErrorElements", () => {
		test("checks an article the reader can read", async () => {
			expect(await unsupportedElements(sectionReader(), "docs/open/page.md")).toEqual([
				expect.objectContaining({ article: expect.objectContaining({ title: "Page" }) }),
			]);
		});

		test("says nothing of an article the reader cannot read", async () => {
			expect(await unsupportedElements(sectionReader(), "docs/closed/secret.md")).toEqual([]);
		});
	});
});
