import { writeFile } from "node:fs/promises";
import { type ConsoleMessage, expect } from "@playwright/test";
import { CATALOG_OPEN } from "@utils/budgets";
import { gotoWhenReady } from "@utils/navigation";
import CatalogPage from "@web/pom/catalog.page";
import { ArticleEditorPom } from "@web/pom/editor.pom";
import { ToolsPanelPom, ToolsPickerPom, WorkspaceToolsPom } from "../pom/workspaceTools.pom";
import { expectToolsState, writeLocalCatalog } from "../utils/toolsApp";
import { describeToolsCloneState, readToolsCloneState } from "../utils/toolsCloneState";
import { seedSharedTools } from "../utils/toolsData";
import { toolsCatalogName } from "../utils/toolsRepo";
import { enterpriseTest } from "./enterprise.fixture";

/** The ordinary catalog the specs insert workspace tools into; local, so nothing in it is ever published. */
export const ARTICLES = "e2e-articles";

export const CATALOG_FRAGMENT = {
	id: "cat-support",
	title: "Support contacts",
	text: "Support contacts of the catalog",
};
export const CATALOG_LOOP = { id: "cat-loop", title: "Looping fragment" };
export const CATALOG_TEMPLATE = { id: "cat-note", title: "Catalog note", text: "Catalog note template" };
/** Named as the workspace skill `ws-skill-style` on purpose: the two are told apart by where they live, not by title. */
export const CATALOG_SKILL = {
	id: "cat-style",
	title: "House style",
	description: "Use for the texts of this catalog only.",
	instruction: "Catalog rule: every article ends with a list of related articles.",
};

export const workspaceFragment = (id: string) => `<fragment id="${id}" type="workspace" branch="master" />`;

const page = (title: string, order: number, body: string) => `---\ntitle: ${title}\norder: ${order}\n---\n\n${body}\n`;

/** Article bodies by file name; a spec overrides the ones it needs. */
export type ArticleBodies = Partial<Record<"host" | "second" | "blank" | "templated", string>>;

/** The article of the ordinary catalog made from the workspace template `ws-instruction`, with no text of its own. */
export const TEMPLATED_ARTICLE = { name: "templated", title: "Templated", template: "ws-instruction" } as const;

const articlesCatalog = (bodies: ArticleBodies) => ({
	".doc-root.yaml": "title: E2E articles\nsyntax: xml\n",
	"host.md": page("Host", 1, bodies.host ?? "Host article"),
	"second.md": page("Second", 2, bodies.second ?? "Second article"),
	"blank.md": page("Blank", 3, bodies.blank ?? ""),
	[`${TEMPLATED_ARTICLE.name}.md`]: `---\ntitle: ${TEMPLATED_ARTICLE.title}\norder: 4\ntemplate: ${TEMPLATED_ARTICLE.template}\n---\n\n${bodies.templated ?? ""}`,
	".gramax": {
		fragments: {
			[`${CATALOG_FRAGMENT.id}.md`]: page(CATALOG_FRAGMENT.title, 1, CATALOG_FRAGMENT.text),
			[`${CATALOG_LOOP.id}.md`]: page(CATALOG_LOOP.title, 2, `<fragment id="${CATALOG_LOOP.id}"/>`),
		},
		templates: {
			[`${CATALOG_TEMPLATE.id}.md`]: page(CATALOG_TEMPLATE.title, 1, CATALOG_TEMPLATE.text),
		},
		agent: {
			skills: {
				[`${CATALOG_SKILL.id}.md`]: page(
					CATALOG_SKILL.title,
					1,
					`${CATALOG_SKILL.description}\n\n${CATALOG_SKILL.instruction}`,
				),
			},
		},
	},
});

export interface WorkspaceToolsWorkerFixture {
	toolsCatalog: string;
	sharedTools: null;
	articles: string;
}

export interface WorkspaceToolsTestFixture {
	/** The page's console and errors during the test, attached when it fails. */
	clientLog: null;
	/** The tools clone's locks before and after each test of the worker, attached when one fails. */
	toolsCloneLog: null;
	/**
	 * Other workers publish to the same tools repository, so opening the tools catalog may ask to synchronize
	 * first, as it asks a person whose colleagues published. The spec agrees, whenever the question comes.
	 */
	syncPrompt: null;
	/** Every test starts with the tools catalog cloned: the worker's first test waits out the first clone. */
	toolsReady: null;
	tools: WorkspaceToolsPom;
	catalogPage: CatalogPage;
	editor: ArticleEditorPom;
	fragmentsPanel: ToolsPanelPom;
	templatesPanel: ToolsPanelPom;
	openFragmentsPicker: () => Promise<ToolsPickerPom>;
	/**
	 * Writes the ordinary catalog afresh — so no test sees what the one before it typed — and opens
	 * one of its articles once the tools catalog is cloned. The navigation is a real page load, which
	 * is what makes the app scan the catalog again.
	 */
	openArticle: (article?: keyof ArticleBodies, bodies?: ArticleBodies) => Promise<void>;
	/** Reloads the current page and waits for the app to be back. */
	reload: () => Promise<void>;
}

const promptHandled = new WeakSet<object>();

/** One line per test this worker ran: the clone is the worker's, so a test can fail on what an earlier one left. */
const workerHistory: string[] = [];
const HISTORY_SHOWN = 12;

export const toolsTest = enterpriseTest.extend<WorkspaceToolsTestFixture, WorkspaceToolsWorkerFixture>({
	role: ["workspaceOwner", { scope: "worker" }],

	toolsCatalog: [
		// biome-ignore lint/correctness/noEmptyPattern: Playwright requires the destructuring form
		async ({}, use) => {
			await use(toolsCatalogName());
		},
		{ scope: "worker" },
	],

	sharedTools: [
		// biome-ignore lint/correctness/noEmptyPattern: Playwright requires the destructuring form
		async ({}, use) => {
			await seedSharedTools();
			await use(null);
		},
		{ scope: "worker", auto: true },
	],

	articles: [
		// biome-ignore lint/correctness/noEmptyPattern: Playwright requires the destructuring form
		async ({}, use) => {
			await use(ARTICLES);
		},
		{ scope: "worker" },
	],

	// Test-scoped, registered once per page: a worker fixture touching the page would open it before the
	// context has its base URL.
	clientLog: [
		async ({ sharedPage }, use, testInfo) => {
			const lines: string[] = [];
			const started = Date.now();
			const stamp = () => `+${Date.now() - started}ms`;
			const onConsole = (message: ConsoleMessage) =>
				lines.push(`${stamp()} ${message.type()}: ${message.text()}`);
			const onError = (error: Error) => lines.push(`${stamp()} pageerror: ${error.stack ?? error.message}`);
			sharedPage.on("console", onConsole);
			sharedPage.on("pageerror", onError);
			await use(null);
			sharedPage.off("console", onConsole);
			sharedPage.off("pageerror", onError);
			if (testInfo.status !== testInfo.expectedStatus && lines.length) {
				const path = testInfo.outputPath("client-log.txt");
				await writeFile(path, lines.join("\n"));
				await testInfo.attach("client-log.txt", { path, contentType: "text/plain" });
			}
		},
		{ auto: true },
	],

	toolsCloneLog: [
		async ({ sharedPage, toolsCatalog }, use, testInfo) => {
			const before = await readToolsCloneState(sharedPage, toolsCatalog);
			await use(null);
			const after = await readToolsCloneState(sharedPage, toolsCatalog);
			const failed = testInfo.status !== testInfo.expectedStatus;
			workerHistory.push(
				`${testInfo.title} [${testInfo.status}] before: ${describeToolsCloneState(before)}; after: ${describeToolsCloneState(after)}`,
			);
			if (!failed) return;
			const path = testInfo.outputPath("tools-clone.txt");
			await writeFile(
				path,
				[
					`Tests of this worker, oldest first (the last ${HISTORY_SHOWN}):`,
					...workerHistory.slice(-HISTORY_SHOWN),
					"",
					`After the failed test: ${JSON.stringify(after, null, 2)}`,
				].join("\n"),
			);
			await testInfo.attach("tools-clone.txt", { path, contentType: "text/plain" });
		},
		{ auto: true },
	],

	syncPrompt: [
		async ({ sharedPage }, use) => {
			if (!promptHandled.has(sharedPage)) {
				promptHandled.add(sharedPage);
				const prompt = sharedPage.getByRole("alertdialog", { name: "Synchronize changes?" });
				await sharedPage.addLocatorHandler(prompt, async () => {
					await prompt.getByRole("button", { name: "Synchronize" }).click();
				});
			}
			await use(null);
		},
		{ auto: true },
	],

	toolsReady: [
		async ({ sharedPage }, use) => {
			await expectToolsState(sharedPage, { status: "ready" }, CATALOG_OPEN);
			await use(null);
		},
		{ auto: true },
	],

	tools: async ({ sharedPage }, use) => {
		await use(new WorkspaceToolsPom(sharedPage));
	},

	catalogPage: async ({ sharedPage, baseURL }, use) => {
		await use(new CatalogPage(sharedPage, baseURL!));
	},

	editor: async ({ catalogPage }, use) => {
		await use(new ArticleEditorPom(catalogPage));
	},

	fragmentsPanel: async ({ sharedPage }, use) => {
		await use(new ToolsPanelPom(sharedPage, "fragment"));
	},

	templatesPanel: async ({ sharedPage }, use) => {
		await use(new ToolsPanelPom(sharedPage, "template"));
	},

	openFragmentsPicker: async ({ sharedPage, editor }, use) => {
		await use(() => ToolsPickerPom.openFragments(sharedPage, editor));
	},

	reload: async ({ sharedPage, catalogPage }, use) => {
		await use(async () => {
			await sharedPage.reload({ waitUntil: "domcontentloaded" });
			await catalogPage.waitForLoad();
		});
	},

	openArticle: async ({ sharedPage, catalogPage, articles, baseURL }, use) => {
		await use(async (article = "host", bodies = {}) => {
			await writeLocalCatalog(sharedPage, articles, articlesCatalog(bodies));
			await gotoWhenReady(sharedPage, `${baseURL}/${articles}/${article}`);
			await catalogPage.waitForLoad();
			await expect(catalogPage.articleTree).toBeVisible();
		});
	},
});
