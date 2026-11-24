import { expect } from "@playwright/test";
import { GIT_CALL, GIT_PUBLISH, HOVER_REVEAL } from "@utils/budgets";
import { ARTICLES, toolsTest as test, workspaceFragment } from "../../fixtures/workspaceTools.fixture";
import { ToolsPickerPom } from "../../pom/workspaceTools.pom";
import {
	discardAll,
	expectToolsState,
	fetchTools,
	publishCatalog,
	readWorkspaceFile,
	syncCatalog,
	TOOLS_FOLDER,
	toolLink,
} from "../../utils/toolsApp";
import { ownedTool, toolFile } from "../../utils/toolsData";
import { readToolsFile, writeToolsFiles } from "../../utils/toolsRepo";

/** Never changed on the remote; the edits here stay in each worker's own clone. */
const LOCAL = ownedTool("ws-local", "Local", "fragments", "Published text of the local tool");

/** What this file publishes over, one per worker so repeats running side by side do not collide. */
const remote = (worker: number) =>
	ownedTool(`ws-remote-${worker}`, `Remote ${worker}`, "fragments", `Remote text v1 of worker ${worker}`);
const template = (worker: number) =>
	ownedTool(
		`ws-published-${worker}`,
		`Published template ${worker}`,
		"templates",
		`Template text v1 of worker ${worker}`,
	);

test.afterEach(async ({ sharedPage, toolsCatalog }) => {
	await discardAll(sharedPage, toolsCatalog);
});

test.describe("A tool changed and not yet published", () => {
	test.beforeAll(async () => {
		await writeToolsFiles(toolFile(LOCAL, 40), "e2e: the local tool");
	});

	// The worker may have cloned the tools before the commit above.
	test.beforeEach(async ({ sharedPage, toolsCatalog }) => {
		await syncCatalog(sharedPage, toolsCatalog);
	});

	const host = { host: workspaceFragment(LOCAL.id) };
	const UNPUBLISHED = "Unpublished text of the local tool";

	test("shows at once in an ordinary catalog, with the yellow dot", async ({
		sharedPage,
		catalogPage,
		editor,
		openArticle,
		openFragmentsPicker,
	}) => {
		await openArticle("host", host);
		await expect(sharedPage.getByText(LOCAL.text!, { exact: true })).toBeVisible();

		await test.step("edit the tool in the tools catalog without publishing", async () => {
			await catalogPage.goto(await toolLink(sharedPage, "fragment", LOCAL.id));
			await editor.rewrite(UNPUBLISHED);
			await expectToolsState(sharedPage, { unpublished: 1 });
		});

		await test.step("the ordinary catalog shows the unpublished text, and the dot tells about it", async () => {
			// One load of the article showed the published text with the edit already on disk; the next load is told
			// by the disk again, so the load is repeated rather than the text waited for on the page that missed it.
			// A miss is a finding, not noise: it stays in the report as an annotation although the test goes green.
			let loads = 0;
			await expect(async () => {
				if (loads++) test.info().annotations.push({ type: "stale-article-load", description: `load ${loads}` });
				await openArticle("host", host);
				await expect(sharedPage.getByText(UNPUBLISHED)).toBeVisible({ timeout: 5_000 });
			}).toPass({ timeout: GIT_CALL });
			await expect(sharedPage.getByText(LOCAL.text!, { exact: true })).toHaveCount(0);

			await editor.focusAtEnd();
			const picker = await openFragmentsPicker();
			await expect(picker.unpublishedDot).toBeVisible();
			await picker.hoverUnpublishedDot();
			await expect(picker.unpublishedTooltip).toContainText(
				"Shared materials (templates, fragments, skills, etc.) have unpublished changes.",
			);
			await expect(picker.unpublishedTooltip).not.toContainText("(1)");

			// Beside the 16px dot, not on it: the area that answers the pointer is wider than the dot. The pointer
			// glides rather than jumps: an open tooltip closes on a pointer move after the pointer has left it.
			await expect(async () => {
				const item = await picker.manage.boundingBox({ timeout: 2_000 });
				const dot = await picker.unpublishedDot.boundingBox({ timeout: 2_000 });
				if (!item || !dot) throw new Error("the manage item or its dot has no box");
				await sharedPage.mouse.move(item.x + 10, item.y + item.height / 2, { steps: 5 });
				await expect(picker.unpublishedTooltip).toBeHidden({ timeout: 2_000 });
				await sharedPage.mouse.move(dot.x - 6, dot.y + dot.height / 2, { steps: 3 });
				await expect(picker.unpublishedTooltip).toBeVisible({ timeout: 2_000 });
			}).toPass({ timeout: HOVER_REVEAL });
			await sharedPage.keyboard.press("Escape");
		});
	});

	test("goes back to the published version on discard, and the dot goes out", async ({
		sharedPage,
		catalogPage,
		editor,
		toolsCatalog,
		openArticle,
		openFragmentsPicker,
	}) => {
		await catalogPage.goto(await toolLink(sharedPage, "fragment", LOCAL.id));
		await editor.rewrite(UNPUBLISHED);
		await expectToolsState(sharedPage, { unpublished: 1 });

		await discardAll(sharedPage, toolsCatalog);
		await expectToolsState(sharedPage, { unpublished: 0 });
		await openArticle("host", host);
		await expect(sharedPage.getByText(LOCAL.text!, { exact: true })).toBeVisible();

		await editor.focusAtEnd();
		const picker = await openFragmentsPicker();
		await expect(picker.manage).toBeVisible();
		await expect(picker.unpublishedDot).toHaveCount(0);
	});
});

test.describe("A tool published by someone else", () => {
	// biome-ignore lint/correctness/noEmptyPattern: Playwright requires the destructuring form
	test.beforeAll(async ({}, testInfo) => {
		await writeToolsFiles(toolFile(remote(testInfo.parallelIndex), 50), "e2e: reset the remote tool");
	});

	test("shows its new version after a fetch, without a pull", async ({
		sharedPage,
		toolsCatalog,
		openArticle,
	}, testInfo) => {
		const tool = remote(testInfo.parallelIndex);
		const host = { host: workspaceFragment(tool.id) };

		await fetchTools(sharedPage, toolsCatalog);
		await openArticle("host", host);
		await expect(sharedPage.getByText(tool.text!, { exact: true })).toBeVisible();

		const next = `Remote text v2 of worker ${testInfo.parallelIndex}`;
		await writeToolsFiles(toolFile(tool, 50, next), "e2e: another user publishes the tool");
		const local = `${TOOLS_FOLDER}/${tool.path}`;
		const before = await readWorkspaceFile(sharedPage, local);

		// `storage/fetch` does nothing while a pull or a reload holds the catalog's folder, as it should: the background
		// fetch comes again later. The fetch is repeated here the same way, or one that lands on a held folder is lost.
		await expect(async () => {
			await fetchTools(sharedPage, toolsCatalog);
			await openArticle("host", host);
			await expect(sharedPage.getByText(next, { exact: true })).toBeVisible({ timeout: 5000 });
		}).toPass({ timeout: GIT_CALL });
		expect(await readWorkspaceFile(sharedPage, local), "the working tree is not pulled").toBe(before);
	});
});

test.describe("A workspace template", () => {
	// biome-ignore lint/correctness/noEmptyPattern: Playwright requires the destructuring form
	test.beforeAll(async ({}, testInfo) => {
		await writeToolsFiles(toolFile(template(testInfo.parallelIndex), 60), "e2e: reset the published template");
	});

	test("applies to an article, which shows the template's next published version", async ({
		sharedPage,
		catalogPage,
		editor,
		toolsCatalog,
		openArticle,
	}, testInfo) => {
		const tool = template(testInfo.parallelIndex);
		await syncCatalog(sharedPage, toolsCatalog);
		await openArticle("blank");

		await test.step("choose the workspace template for the article", async () => {
			const picker = await ToolsPickerPom.openTemplates(sharedPage);
			await picker.choose(tool.id);
			await expect(sharedPage.getByText(tool.text!, { exact: true })).toBeVisible();
			await expect
				.poll(() => readWorkspaceFile(sharedPage, `${ARTICLES}/blank.md`))
				.toContain(`template: ${tool.id}`);
		});

		const next = `Template text v2 of worker ${testInfo.parallelIndex}`;
		await test.step("edit and publish the template", async () => {
			await catalogPage.goto(await toolLink(sharedPage, "template", tool.id));
			await editor.rewrite(next);
			await expect(editor.title).toHaveText(tool.title);
			await expect(editor.body.getByText(next, { exact: true })).toBeVisible();
			await publishCatalog(sharedPage, toolsCatalog, "e2e: publish the template");
			await expectToolsState(sharedPage, { unpublished: 0 }, GIT_PUBLISH);
			expect(await readToolsFile(tool.path)).toContain(next);
		});

		await test.step("the article on it shows the published version", async () => {
			await catalogPage.goto(`/${ARTICLES}/blank`);
			await expect(sharedPage.getByText(next, { exact: true })).toBeVisible();
		});
	});
});
