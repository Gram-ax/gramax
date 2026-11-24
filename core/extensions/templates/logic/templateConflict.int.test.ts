import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import getApp from "@app/node/app";
import type Application from "@app/types/Application";
import Path from "@core/FileProvider/Path/Path";
import type { Article } from "@core/FileStructue/Article/Article";
import type { Catalog } from "@core/FileStructue/Catalog/Catalog";

let root: string;
let app: Application;
let catalog: Catalog;

const conflictedTemplate = [
	"---",
	"title: Incident",
	"---",
	"",
	"<<<<<<< HEAD",
	"Mine",
	"=======",
	"Incoming",
	">>>>>>> main",
	"",
].join("\n");

const plainTemplate = "---\ntitle: Report\n---\n\nSteps to reproduce\n";

const fromTemplate = (id: string) => `---\ntitle: Page\ntemplate: ${id}\n---\n`;

const contentOf = (path: string) =>
	catalog.findItemByItemPath<Article>(catalog.getItemRefPath(new Path(path))).getContent();

describe("An article that stands on a template", () => {
	beforeAll(async () => {
		root = mkdtempSync(join(tmpdir(), "gx-template-conflict-"));
		for (const [path, content] of [
			["docs/.doc-root.yaml", "title: Docs\n"],
			["docs/.gramax/templates/incident.md", conflictedTemplate],
			["docs/.gramax/templates/report.md", plainTemplate],
			["docs/incident.md", fromTemplate("incident")],
			["docs/report.md", fromTemplate("report")],
		]) {
			mkdirSync(dirname(join(root, path)), { recursive: true });
			writeFileSync(join(root, path), content);
		}
		process.env.ROOT_PATH = root;
		delete global.app;
		app = await getApp();
		catalog = await app.wm.current().getContextlessCatalog("docs");
	}, 60_000);

	afterAll(() => {
		rmSync(root, { recursive: true, force: true });
		delete global.app;
	});

	test("takes the body of a template that has nothing in dispute", async () => {
		expect(await contentOf("report.md")).toContain("Steps to reproduce");
	});

	// The picker refuses a conflicted template, and the picker is not the only way in: the property
	// survives a sync that conflicts the template, and every read would then copy git's markers into
	// the article, where nothing marks them as a decision.
	test("takes nothing from a template whose conflict is unanswered", async () => {
		expect(await contentOf("incident.md")).toBe("");
	});
});
