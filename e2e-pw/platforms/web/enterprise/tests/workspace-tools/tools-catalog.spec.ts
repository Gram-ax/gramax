import { expect } from "@playwright/test";
import { GIT_PUBLISH } from "@utils/budgets";
import { addRootArticleButton, addSubArticleButton, articleActionsButton, navItem } from "@utils/catalogTree";
import { toolsTest as test, workspaceFragment } from "../../fixtures/workspaceTools.fixture";
import {
	discardAll,
	expectToolsState,
	publishCatalog,
	syncCatalog,
	toolLink,
	toolsLinks,
	toolsState,
} from "../../utils/toolsApp";
import { ownedTool, TOOLS, toolFile } from "../../utils/toolsData";
import { writeToolsFiles } from "../../utils/toolsRepo";
import { withToolsRepoLock } from "../../utils/toolsRepoLock";
import { dragInto, switchUiLanguage } from "../../utils/ui";

const toolsCatalogUrl = async (page: Parameters<typeof toolsLinks>[0]) => (await toolsLinks(page)).catalog;

test.describe("Ways into the tools catalog", () => {
	test("the account menu holds Shared materials right under Settings", async ({ sharedPage, tools, catalogPage }) => {
		await expectToolsState(sharedPage, { status: "ready" });
		await catalogPage.goto("/");
		await tools.openAccountMenu();

		// The item draws once the page knows the tools, after the menu itself.
		await expect(tools.accountItem).toBeVisible();
		const entries = (await sharedPage.getByRole("menuitem").allInnerTexts()).map((entry) => entry.trim());
		expect(entries[entries.indexOf("Settings") + 1], `account menu: ${entries.join(" | ")}`).toBe(
			"Shared materials",
		);
		await sharedPage.keyboard.press("Escape");
	});

	test("the account menu's Shared materials says what they are on hover", async ({
		sharedPage,
		tools,
		catalogPage,
	}) => {
		await expectToolsState(sharedPage, { status: "ready" });
		await catalogPage.goto("/");
		await tools.openAccountMenu();

		await tools.accountItem.hover();
		await expect(sharedPage.getByRole("tooltip")).toHaveText(
			"Fragments, templates and skills shared by every catalog in the workspace",
		);
		await sharedPage.keyboard.press("Escape");
	});

	test("the account menu's Shared materials opens the catalog, whose own account menu no longer holds it", async ({
		sharedPage,
		tools,
		catalogPage,
		toolsCatalog,
	}) => {
		await expectToolsState(sharedPage, { status: "ready" });
		await catalogPage.goto("/");
		await tools.openFromAccountMenu();
		await expect(sharedPage).toHaveURL(new RegExp(`/${toolsCatalog}(/|$)`));
		await expect(navItem(sharedPage, "Fragments")).toBeVisible();
		await expect(navItem(sharedPage, "Templates")).toBeVisible();

		await tools.openAccountMenu();
		await expect(sharedPage.getByRole("menuitem", { name: "Settings" })).toBeVisible();
		await expect(tools.accountItem).toHaveCount(0);
		await sharedPage.keyboard.press("Escape");
	});

	test("an ordinary catalog's … menu leaves the way in to the account menu", async ({ tools, openArticle }) => {
		await openArticle();
		await tools.openCatalogMenu();
		await expect(tools.catalogMenu.getByRole("menuitem").first()).toBeVisible();
		await expect(tools.catalogOpenItem).toHaveCount(0);
	});
});

test.describe("Restrictions of the tools catalog", () => {
	test.afterEach(async ({ sharedPage, toolsCatalog }) => {
		await discardAll(sharedPage, toolsCatalog);
	});

	test("its menu holds only Check for errors and Reload", async ({ sharedPage, catalogPage, tools }) => {
		await catalogPage.goto(await toolsCatalogUrl(sharedPage));
		const menu = await catalogPage.getCatalogActions();
		await menu.open();

		await expect.poll(async () => (await menu.getItems()).map((item) => item.title)).toHaveLength(2);
		await menu.findItemByTitle("Check for errors");
		await expect(tools.catalogReloadItem).toBeVisible();
	});

	test("a tool offers only Delete, and a new title keeps its URL", async ({
		sharedPage,
		catalogPage,
		editor,
		reload,
	}) => {
		const url = await toolLink(sharedPage, "fragment", TOOLS.disclaimer.id);
		await catalogPage.goto(url);

		const row = navItem(sharedPage, TOOLS.disclaimer.title);
		await row.hover();
		await expect(sharedPage.getByRole("button", { name: "Delete" })).toHaveCount(0);
		const actions = articleActionsButton(sharedPage, TOOLS.disclaimer.title);
		await actions.click();
		await expect(sharedPage.getByRole("menuitem")).toHaveText(["Delete"]);
		await sharedPage.keyboard.press("Escape");
		await expect(actions).toBeFocused();

		await editor.body.getByText(TOOLS.disclaimer.title, { exact: true }).first().click();
		await editor.press("End");
		await editor.type(" renamed");
		await editor.forceSave();

		// The navigation takes a new title on the next load, in any catalog.
		await reload();
		await expect(navItem(sharedPage, `${TOOLS.disclaimer.title} renamed`)).toBeVisible();
		await expect(sharedPage).toHaveURL((current) => current.pathname === url);
	});

	test("the groups cannot be dragged, renamed or deleted", async ({ sharedPage, catalogPage }) => {
		const { catalog } = await toolsLinks(sharedPage);
		await catalogPage.goto(catalog);

		for (const group of ["Fragments", "Templates"]) {
			await expect(navItem(sharedPage, group)).not.toHaveAttribute("aria-roledescription", "draggable");
			// A group has no actions: it offers only its row's plus, a place for a new tool.
			await navItem(sharedPage, group).hover();
			await expect(addSubArticleButton(sharedPage, group)).toBeVisible();
			await expect(articleActionsButton(sharedPage, group)).toHaveCount(0);
			await expect(navItem(sharedPage, group).getByRole("button", { name: "Delete" })).toHaveCount(0);
		}
	});

	test("a group opens read-only", async ({ sharedPage, catalogPage, editor }) => {
		const { fragments } = await toolsLinks(sharedPage);
		await catalogPage.goto(fragments);

		await expect(sharedPage.getByRole("heading", { name: "Fragments" }).first()).toBeVisible();
		await expect(editor.body).toHaveCount(0);
	});

	test("new tools are created inside a group, never at the root", async ({ sharedPage, catalogPage }) => {
		const { catalog, fragments } = await toolsLinks(sharedPage);
		await catalogPage.goto(catalog);

		await expect(navItem(sharedPage, "Fragments")).toBeVisible();
		await expect(addRootArticleButton(sharedPage)).toHaveCount(0);

		await expect(addSubArticleButton(sharedPage, "Fragments")).toBeEnabled();
		await addSubArticleButton(sharedPage, "Fragments").click();
		await expect(sharedPage).toHaveURL((current) => current.pathname.startsWith(`${fragments}/`));
	});
});

test.describe("Group names", () => {
	test.afterEach(async ({ sharedPage }) => {
		await switchUiLanguage(sharedPage, "English");
	});

	test("follow the interface language, and so does a tool without a title", async ({ sharedPage, catalogPage }) => {
		const url = await toolsCatalogUrl(sharedPage);
		// The navigation names itself in the interface language too, so the rows are found by their own names.
		const row = (name: string) => sharedPage.getByRole("navigation").getByRole("button", { name, exact: true });

		await switchUiLanguage(sharedPage, "Русский");
		await catalogPage.goto(url);
		await expect(row("Фрагменты")).toBeVisible();
		await expect(row("Шаблоны")).toBeVisible();
		await expect(row("Без названия")).toBeVisible();
		await expect(row(TOOLS.untitled.id)).toHaveCount(0);

		await switchUiLanguage(sharedPage, "English");
		await catalogPage.goto(url);
		await expect(row("Fragments")).toBeVisible();
		await expect(row("Templates")).toBeVisible();
		await expect(row("Untitled")).toBeVisible();
	});
});

/**
 * The tool this block renames, moves and publishes. Each worker owns its own copy, so repeats of the
 * block running side by side never publish over one another.
 */
const movable = (worker: number) => ({
	tool: ownedTool(`ws-movable-${worker}`, `Movable ${worker}`, "fragments", `Movable fragment text ${worker}`),
	archive: { title: `Archive ${worker}`, path: `fragments/ws-archive-${worker}/_index.md` },
});

test.describe("Renaming and moving a tool", () => {
	// biome-ignore lint/correctness/noEmptyPattern: Playwright requires the destructuring form
	test.beforeAll(async ({}, testInfo) => {
		const { tool, archive } = movable(testInfo.parallelIndex);
		await writeToolsFiles(
			{
				...toolFile(tool, 20),
				[archive.path]: `---\ntitle: ${archive.title}\norder: 30\n---\n\nArchive section\n`,
				[archive.path.replace("_index.md", `${tool.id}.md`)]: null,
			},
			"e2e: reset the movable tool",
		);
	});

	test.afterEach(async ({ sharedPage, toolsCatalog }) => {
		await discardAll(sharedPage, toolsCatalog);
	});

	test("keeps the fragment in an ordinary catalog, before and after publishing", async ({
		sharedPage,
		catalogPage,
		editor,
		toolsCatalog,
		openArticle,
		reload,
	}, testInfo) => {
		const { tool, archive } = movable(testInfo.parallelIndex);
		await syncCatalog(sharedPage, toolsCatalog);
		const host = { host: workspaceFragment(tool.id) };
		await openArticle("host", host);
		await expect(sharedPage.getByText(tool.text!)).toBeVisible();

		await test.step("rename the tool and move it into another folder of the group", async () => {
			await catalogPage.goto(await toolLink(sharedPage, "fragment", tool.id));
			await editor.body.getByText(tool.title, { exact: true }).first().click();
			await editor.press("End");
			await editor.type(" renamed");
			await editor.forceSave();
			// Up to date before the page loads again, or it opens with "Synchronize changes?" over the drag below.
			await syncCatalog(sharedPage, toolsCatalog);
			await reload();

			const renamed = navItem(sharedPage, `${tool.title} renamed`);
			await expect(renamed).toBeVisible();
			await dragInto(sharedPage, renamed, navItem(sharedPage, archive.title));
			await expect
				.poll(async () => {
					const state = await toolsState(sharedPage);
					return state.enabled ? state.unpublished : 0;
				})
				.toBeGreaterThan(0);
		});

		await test.step("the ordinary catalog still shows it from the unpublished change", async () => {
			await openArticle("host", host);
			await expect(sharedPage.getByText(tool.text!)).toBeVisible();
		});

		await test.step("and from the published one", async () => {
			await publishCatalog(sharedPage, toolsCatalog, "e2e: rename and move a tool");
			await expectToolsState(sharedPage, { unpublished: 0 }, GIT_PUBLISH);
			await openArticle("host", host);
			await expect(sharedPage.getByText(tool.text!)).toBeVisible();
		});
	});
});

test.describe("Publishing the tools catalog", () => {
	test.afterEach(async ({ sharedPage, catalogPage, toolsCatalog }) => {
		// The new tools are open: discarding them under the page makes it report the article gone.
		await catalogPage.goto((await toolsLinks(sharedPage)).catalog);
		await discardAll(sharedPage, toolsCatalog);
	});

	test("lists a new fragment and a new template", async ({ sharedPage, catalogPage, toolsCatalog, editor }) => {
		// A pull that lands while the new tools are open is another story: no one publishes until this test is over.
		await withToolsRepoLock(async () => {
			await syncCatalog(sharedPage, toolsCatalog);
			const { catalog, fragments, templates } = await toolsLinks(sharedPage);
			await catalogPage.goto(catalog);

			for (const [group, link] of [
				["Fragments", fragments],
				["Templates", templates],
			] as const) {
				await navItem(sharedPage, group).hover();
				await addSubArticleButton(sharedPage, group).click();
				await expect(sharedPage).toHaveURL((current) => current.pathname.startsWith(`${link}/`));
				// The address moves before the page: the new tool's row lands in the tree with it and pushes the next
				// group out from under a hover that came first, taking the hover-revealed button with it.
				await expect(editor.body).toBeFocused();
			}

			const git = catalogPage.git();
			await git.openPublish();
			await expect(git.publishTab.getByText("Fragments", { exact: true })).toBeVisible();
			await expect(git.noChanges).toHaveCount(0);

			// The list renders only the rows near its viewport, and a new tool renumbers its siblings.
			await expect(async () => {
				const panel = await git.publishTab.boundingBox();
				if (panel) await sharedPage.mouse.move(panel.x + panel.width / 2, panel.y + panel.height / 2);
				await sharedPage.mouse.wheel(0, 2000);
				await expect(git.publishTab.getByText("Templates", { exact: true })).toBeVisible({ timeout: 500 });
			}).toPass();
		});
	});
});
