import { existsSync, readdirSync, readFileSync } from "node:fs";
import { extname, join } from "node:path";
import { fileURLToPath } from "node:url";
import type { Page } from "@playwright/test";
import type CatalogPage from "@web/pom/catalog.page";
import type { FileTree } from "@web/utils";
import { diffPanel } from "@web/utils/diffSeam";
import { prepareLinkedCatalog, remoteCatalogUrl } from "../git/catalog-setup";

export const FIXTURES = fileURLToPath(
	new URL("../../../../../../core/extensions/git/core/Diff/fixtures", import.meta.url),
);

const OWN_FILES = new Set(["before.md", "after.md", "changes.json", "trees.json"]);
const TEXT = new Set([".md", ".yaml", ".yml", ".svg", ".puml", ".mermaid", ".json"]);

const MARKDOWN: Record<string, { before: string; after: string }> = {
	"image-replaced": {
		before: "Схема маршрута:\n\n![](route.png)\n\nНиже пояснение.\n",
		after: "Схема маршрута:\n\n![](route-v2.png)\n\nНиже пояснение.\n",
	},
	"moved-list-edited": {
		before: "- Первый пункт\n- Второй пункт\n\nАбзац после списка\n",
		after: "Абзац после списка\n\n- Первый пункт\n- Второй пункт изменен\n",
	},
	"nested-image-replaced": {
		before: "Список схем:\n\n- Первая\n\n  ![](a.png)\n\n- Вторая\n",
		after: "Список схем:\n\n- Первая\n\n  ![](b.png)\n\n- Вторая\n",
	},
	"nested-image-replaced-missing": {
		before: "Список схем:\n\n- Первая\n\n  ![](missing-old.png)\n\n- Вторая\n",
		after: "Список схем:\n\n- Первая\n\n  ![](missing-new.png)\n\n- Вторая\n",
	},
};

const markdownOf = (id: string, side: "before" | "after") => {
	const path = join(FIXTURES, id, `${side}.md`);
	return existsSync(path) ? readFileSync(path, "utf8") : MARKDOWN[id]?.[side];
};

export const situationIds = readdirSync(FIXTURES, { withFileTypes: true })
	.filter((entry) => entry.isDirectory() && markdownOf(entry.name, "before") !== undefined)
	.map((entry) => entry.name)
	.sort((left, right) => left.localeCompare(right));

const article = (id: string, body: string) => `---\ntitle: ${id}\n---\n\n${body}`;

const resourceFiles = (id: string) => readdirSync(join(FIXTURES, id)).filter((file) => !OWN_FILES.has(file));

const fragments = (): FileTree =>
	Object.fromEntries(
		situationIds.flatMap((id) =>
			resourceFiles(id)
				.filter((file) => extname(file) === ".md")
				.map((file) => [file, readFileSync(join(FIXTURES, id, file), "utf8")]),
		),
	);

const resources = (id: string): FileTree =>
	Object.fromEntries(
		resourceFiles(id)
			.filter((file) => extname(file) !== ".md")
			.map((file) => {
				const content = readFileSync(join(FIXTURES, id, file));
				return [file, TEXT.has(extname(file)) ? content.toString("utf8") : Array.from(content)];
			}),
	);

const beforeTree = (name: string): FileTree => ({
	[name]: {
		".doc-root.yaml": `title: ${name}\n`,
		"test.md": "---\ntitle: Test\n---\n\nA\n",
		".gramax": { fragments: fragments() },
		...Object.fromEntries(
			situationIds.map((id) => [id, { "_index.md": article(id, markdownOf(id, "before")), ...resources(id) }]),
		),
	},
});

const afterTree = (name: string): FileTree => ({
	[name]: Object.fromEntries(situationIds.map((id) => [id, { "_index.md": article(id, markdownOf(id, "after")) }])),
});

const prepareSituationCatalog = async (catalogPage: CatalogPage, page: Page, name: string) => {
	await prepareLinkedCatalog(catalogPage, page, { name, files: beforeTree(name) });
	await catalogPage.git().closePublish();
	await catalogPage.createFileTree(page, afterTree(name));
	await page.evaluate(async (catalogName) => {
		const app = await window.app!;
		const commands = await window.debug.commands();
		await commands.versionControl.addAll.do({
			catalogName,
			ctx: await app.contextFactory.fromWeb({ language: "ru" }),
		});
	}, name);
	return name;
};

let prepared: Promise<string> | undefined;

export const situationCatalog = (catalogPage: CatalogPage, page: Page, name: string) => {
	prepared ??= prepareSituationCatalog(catalogPage, page, name);
	return prepared;
};

export const situationUrl = (name: string, id: string) => `${remoteCatalogUrl(name, id)}?diff=1&oldScope=HEAD`;

export const openSituation = async (catalogPage: CatalogPage, page: Page, name: string, id: string) => {
	await catalogPage.goto(situationUrl(name, id));
	await catalogPage.waitForLoad();
	await diffPanel(page).waitFor({ state: "visible", timeout: 60_000 });
};
