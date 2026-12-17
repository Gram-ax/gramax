import { writeFile } from "node:fs/promises";
import { expect } from "@playwright/test";
import { CATALOG_OPEN, GIT_CALL } from "@utils/budgets";
import { gotoWhenReady } from "@utils/navigation";
import {
	ARTICLES,
	TEMPLATED_ARTICLE,
	toolsTest as test,
	workspaceFragment,
} from "../../fixtures/workspaceTools.fixture";
import { WorkspaceToolsPom } from "../../pom/workspaceTools.pom";
import { holdRequests, recordResponses, refuseRequests, toolsGitUrl, WORKSPACE_CONFIG_URL } from "../../utils/network";
import {
	discardAll,
	expectToolsState,
	readWorkspaceFile,
	refreshWorkspaceConfig,
	removeToolsWhileClosed,
	setConfiguredToolsRepository,
	TOOLS_FOLDER,
	toolLink,
	toolsOnDisk,
	toolsState,
} from "../../utils/toolsApp";
import { TOOLS } from "../../utils/toolsData";
import { toolsCatalogName, toolsRepoPath } from "../../utils/toolsRepo";

const GES_CATALOGS = ["catalog-owner", "editor", "reader", "reviewer"];
// A card of the home page names a catalog by its title, or by its repository when it is only offered to clone.
const TOOLS_CARD = new RegExp(`^(${toolsCatalogName()}|Shared materials|Общие материалы)$`);
const MISSING_REPOSITORY = `${toolsRepoPath()}-missing`;
const FRAGMENT_LOADING = "The fragment will appear once the shared materials have loaded";
const MISSING_FRAGMENT = "e2e-missing-fragment";

test.describe("Loading the workspace tools", () => {
	test("clones the tools catalog on the first load of the workspace, without blocking the page", async ({
		newSession,
	}) => {
		const { page, signIn } = await newSession("workspaceOwner");
		const tools = new WorkspaceToolsPom(page);
		const clone = await holdRequests(page.context(), toolsGitUrl(toolsRepoPath()));

		await signIn();
		await clone.reached;

		await test.step("the indicator is up while the clone runs, and the page works", async () => {
			await expect(tools.loadingIndicator).toBeVisible();
			for (const name of GES_CATALOGS)
				await expect(page.getByRole("heading", { name, exact: true })).toBeVisible();
			await tools.openAccountMenu();
			await page.keyboard.press("Escape");
			await expectToolsState(page, { status: "cloning", onDisk: false });
		});

		await clone.release();

		await test.step("the catalog lands in the tools folder and stays off the home page", async () => {
			await expect(tools.loadingIndicator).toBeHidden({ timeout: CATALOG_OPEN });
			await expectToolsState(page, { status: "ready", onDisk: true });
			expect(await toolsOnDisk(page)).toBe(true);
			for (const name of GES_CATALOGS)
				await expect(page.getByRole("heading", { name, exact: true })).toBeVisible();
			await expect(page.getByRole("heading", { name: TOOLS_CARD })).toHaveCount(0);
		});
	});

	const fragmentHost = `Before the fragment\n\n${workspaceFragment(TOOLS.shared.id)}\n\nAfter the fragment`;

	test("clones the catalog again when it is gone from disk, into the open article without a page reload", async ({
		sharedPage,
		editor,
		openArticle,
	}) => {
		await openArticle("host", { host: `${fragmentHost}\n\n${workspaceFragment(MISSING_FRAGMENT)}` });
		await expect(sharedPage.getByText(TOOLS.shared.text)).toBeVisible();

		await test.step("the folder is deleted, and the next load clones it back while the article stays usable", async () => {
			const returnTo = await removeToolsWhileClosed(sharedPage);
			const clone = await holdRequests(sharedPage.context(), toolsGitUrl(toolsRepoPath()));
			await gotoWhenReady(sharedPage, returnTo);
			await clone.reached;
			await expect(sharedPage.getByText(TOOLS.shared.text)).toBeHidden();
			await expect(editor.body.getByText(FRAGMENT_LOADING, { exact: true })).toHaveCount(2);

			// The article stays editable while the tools load, caret in the first paragraph.
			await editor.body.getByText("Before the fragment", { exact: true }).click();
			await editor.press("End");
			await editor.type(" typed");

			await clone.release();
			await expectToolsState(sharedPage, { status: "ready", onDisk: true });
		});

		await test.step("the fragment shows in the open article without a page reload, and the typing survives", async () => {
			await expect(editor.body.getByText(TOOLS.shared.text, { exact: true })).toBeVisible();
			await expect(editor.body.getByText(FRAGMENT_LOADING, { exact: true })).toHaveCount(0);
			// A fragment the tools lack says so once they land, instead of waiting for them.
			await expect(
				editor.body.getByText(
					`Fragment ${MISSING_FRAGMENT} was found neither in the catalog nor in the shared materials`,
					{ exact: true },
				),
			).toBeVisible();
			// Where the next keystroke lands says whether the caret stayed put.
			await editor.type("X");
			await expect(editor.body.getByText("Before the fragment typedX", { exact: true })).toBeVisible();
			await expect(editor.body.getByText("After the fragment", { exact: true })).toBeVisible();
			await editor.forceSave();
			await expect
				.poll(() => readWorkspaceFile(sharedPage, `${ARTICLES}/host.md`))
				.toContain("Before the fragment typedX");
			expect(await readWorkspaceFile(sharedPage, `${ARTICLES}/host.md`)).toContain(
				workspaceFragment(TOOLS.shared.id),
			);
		});
	});

	test("keeps the workspace config for five minutes, then asks GES, which answers 304", async ({
		sharedPage,
		openArticle,
		reload,
	}) => {
		await openArticle("host", { host: fragmentHost });
		await expect(sharedPage.getByText(TOOLS.shared.text)).toBeVisible();

		// Start with the current GES config so expiry checks revalidation of an unchanged config.
		await refreshWorkspaceConfig(sharedPage);

		await test.step("reloading within five minutes renders the fragment without a config request", async () => {
			const config = recordResponses(sharedPage.context(), WORKSPACE_CONFIG_URL);
			await reload();
			await expect(sharedPage.getByText(TOOLS.shared.text)).toBeVisible();
			config.stop();
			expect(config.statuses, "workspace config requests").toEqual([]);
		});

		await test.step("once the five minutes are up, GES answers 304 and the fragment still renders", async () => {
			await sharedPage.evaluate(async () => {
				const { wm } = await window.app!;
				const yaml = wm.current().yaml();
				yaml.set("enterprise", { ...yaml.inner().enterprise, lastUpdateDate: 0 });
				await yaml.save();
			});
			const config = recordResponses(sharedPage.context(), WORKSPACE_CONFIG_URL);
			await reload();
			await expect(sharedPage.getByText(TOOLS.shared.text)).toBeVisible();
			// A page load may ask more than once; every answer is "not modified".
			await expect
				.poll(() => config.statuses.length, { message: "workspace config responses" })
				.toBeGreaterThan(0);
			expect(new Set(config.statuses), "workspace config responses").toEqual(new Set([304]));
			config.stop();
			await expectToolsState(sharedPage, { status: "ready", onDisk: true });
		});
	});

	test("a template article open while the tools load shows its workspace template once they land, without a reload", async ({
		sharedPage,
		editor,
		openArticle,
	}) => {
		await openArticle(TEMPLATED_ARTICLE.name);
		await expect(sharedPage.getByText(TOOLS.instruction.text, { exact: true })).toBeVisible();

		const returnTo = await removeToolsWhileClosed(sharedPage);
		const clone = await holdRequests(sharedPage.context(), toolsGitUrl(toolsRepoPath()));
		await gotoWhenReady(sharedPage, returnTo);
		await clone.reached;
		await expect(editor.body.getByText(TEMPLATED_ARTICLE.title, { exact: true })).toBeVisible();
		await expect(sharedPage.getByText(TOOLS.instruction.text, { exact: true })).toBeHidden();
		// Survives only as long as the document does: a page load would drop it.
		await sharedPage.evaluate(() => {
			(window as unknown as { e2eSamePage: boolean }).e2eSamePage = true;
		});

		await clone.release();
		await expectToolsState(sharedPage, { status: "ready", onDisk: true });
		await expect(sharedPage.getByText(TOOLS.instruction.text, { exact: true })).toBeVisible();
		expect(
			await sharedPage.evaluate(() => (window as unknown as { e2eSamePage?: boolean }).e2eSamePage),
			"the page was not loaded again",
		).toBe(true);
	});

	test.describe("errors", () => {
		test.afterEach(async ({ sharedPage, toolsCatalog, reload }) => {
			await setConfiguredToolsRepository(sharedPage, toolsRepoPath());
			await reload();
			await expectToolsState(
				sharedPage,
				{ catalogName: toolsCatalog, status: "ready", onDisk: true },
				CATALOG_OPEN,
			);
		});

		test("an unreachable repository shows the error and Reload, and no way into the tools while nothing is on disk", async ({
			sharedPage,
			tools,
			openArticle,
		}, testInfo) => {
			await openArticle();
			await setConfiguredToolsRepository(sharedPage, MISSING_REPOSITORY);
			await gotoWhenReady(sharedPage, await removeToolsWhileClosed(sharedPage));

			await expect(tools.errorModal).toBeVisible({ timeout: GIT_CALL });
			await expect(tools.errorModal).not.toHaveText("");
			await expect(tools.errorReload).toBeVisible();
			await expect(tools.errorModal.getByRole("button").last(), "Close is the last footer button").toHaveText(
				"Close",
			);
			await expect(tools.errorGoto).toHaveCount(0);
			// The dialog stays until it is closed: the failure is part of the state, not a passing event.
			await expectToolsState(sharedPage, { status: "error", onDisk: false });
			await expect(tools.errorModal).toBeVisible();

			await test.step("the error reads as plain text, without markup or technical details", async () => {
				const shot = testInfo.outputPath("error-modal.png");
				await tools.errorModal.screenshot({ path: shot });
				await testInfo.attach("error-modal.png", { path: shot, contentType: "image/png" });
				const text = testInfo.outputPath("error-modal.txt");
				await writeFile(text, await tools.errorModal.ariaSnapshot());
				await testInfo.attach("error-modal.txt", { path: text, contentType: "text/plain" });
				await expect(tools.errorModal).toHaveAccessibleDescription(
					"The shared materials repository was not found, or you have no access to it. Contact the workspace administrator.",
				);
				// No markup, no call dump, nothing that names the user, the server or the repository.
				await expect(tools.errorModal).not.toHaveAccessibleDescription(
					/Args|@test\.com|enterprise\.gramax\.local|\.git|<|cancelToken/,
				);
			});

			await tools.closeErrorModal();
		});

		test("a failed update of the cloned catalog is told by a warning icon on the home page, and the tools on disk stay on the page", async ({
			sharedPage,
			tools,
			openArticle,
			reload,
		}) => {
			await openArticle("host", { host: workspaceFragment(TOOLS.shared.id) });
			await expect(sharedPage.getByText(TOOLS.shared.text)).toBeVisible();
			const restore = await refuseRequests(sharedPage.context(), toolsGitUrl(toolsRepoPath()));
			try {
				// The background fetch of every catalog runs a few seconds after the page loads.
				await reload();
				const articleUrl = sharedPage.url();
				// The icon lives in the top menu of the home page; a full load runs the failing fetch again.
				await gotoWhenReady(sharedPage, "/");
				await expect(tools.updateFailedIcon).toBeVisible({ timeout: GIT_CALL });
				await tools.updateFailedIcon.click();
				await expect(tools.updateFailedDetails).toContainText("The last downloaded versions are shown.");
				await expect(tools.updateFailedDetails).toContainText(
					/Check your internet connection|Ask the workspace administrator|retried/,
				);
				await expect(tools.errorModal).toHaveCount(0);
				// The failure is confirmed: the tools on disk still serve the article, with no dialog.
				await gotoWhenReady(sharedPage, articleUrl);
				await expect(sharedPage.getByText(TOOLS.shared.text)).toBeVisible();
				await expect(tools.errorModal).toHaveCount(0);
			} finally {
				await restore();
			}
		});
	});
});

test.describe("Reload of the tools catalog", () => {
	test.afterEach(async ({ sharedPage, toolsCatalog }) => {
		await discardAll(sharedPage, toolsCatalog);
	});

	test("asks first when there are unpublished changes, and names their number", async ({
		sharedPage,
		tools,
		editor,
		catalogPage,
		toolsCatalog,
	}) => {
		await catalogPage.goto(await toolLink(sharedPage, "fragment", TOOLS.disclaimer.id));
		await editor.rewrite(`${TOOLS.disclaimer.text} with a local edit`);
		await catalogPage.goto(await toolLink(sharedPage, "fragment", TOOLS.shared.id));
		await editor.rewrite(`${TOOLS.shared.text} with a local edit`);
		await expectToolsState(sharedPage, { unpublished: 2 });
		const state = await toolsState(sharedPage);
		const unpublished = state.enabled ? state.unpublished : -1;
		const publish = catalogPage.git().publishTrigger;
		await expect(publish).toContainText(String(unpublished));

		// Straight after the edit: the server counts the changes itself and asks to confirm their loss.
		await tools.reloadFromCatalogMenu();
		await expect(tools.reloadConfirm).toBeVisible();
		await expect(tools.reloadConfirm).toHaveAccessibleDescription(
			`Unpublished changes (${unpublished}) will be lost.`,
		);
		await tools.reloadConfirmButton.click();

		await expectToolsState(
			sharedPage,
			{ catalogName: toolsCatalog, status: "ready", unpublished: 0 },
			CATALOG_OPEN,
		);
		await expect(publish).not.toContainText(/\d/);
		for (const tool of [TOOLS.disclaimer, TOOLS.shared])
			expect(await readWorkspaceFile(sharedPage, `${TOOLS_FOLDER}/${tool.path}`)).not.toContain(
				"with a local edit",
			);
	});

	test("keeps the folder and says why when the repository cannot be reached", async ({
		sharedPage,
		tools,
		catalogPage,
		reload,
	}) => {
		await catalogPage.goto(await toolLink(sharedPage, "fragment", TOOLS.disclaimer.id));
		await expectToolsState(sharedPage, { status: "ready", unpublished: 0 });
		const restore = await refuseRequests(sharedPage.context(), toolsGitUrl(toolsRepoPath()));
		try {
			await reload();
			await tools.reloadFromCatalogMenu();

			await expect(tools.reloadRefused).toBeVisible({ timeout: GIT_CALL });
			await expect(tools.reloadRefused).toHaveAccessibleDescription(/server is unreachable/);
			expect(await toolsOnDisk(sharedPage)).toBe(true);
			await expectToolsState(sharedPage, { onDisk: true });
			await tools.reloadRefusedClose.click();
		} finally {
			await restore();
		}
	});

	test("keeps the folder, and the change the user agreed to lose, when the repository cannot be reached", async ({
		sharedPage,
		tools,
		editor,
		catalogPage,
		reload,
	}) => {
		await catalogPage.goto(await toolLink(sharedPage, "fragment", TOOLS.disclaimer.id));
		await editor.rewrite(`${TOOLS.disclaimer.text} with a local edit`);
		await expectToolsState(sharedPage, { unpublished: 1 });
		const restore = await refuseRequests(sharedPage.context(), toolsGitUrl(toolsRepoPath()));
		try {
			await reload();
			await tools.reloadFromCatalogMenu();
			await expect(tools.reloadConfirm).toBeVisible();
			await tools.reloadConfirmButton.click();

			await expect(tools.reloadRefused).toBeVisible({ timeout: GIT_CALL });
			expect(await toolsOnDisk(sharedPage)).toBe(true);
			expect(await readWorkspaceFile(sharedPage, `${TOOLS_FOLDER}/${TOOLS.disclaimer.path}`)).toContain(
				"with a local edit",
			);
			await expectToolsState(sharedPage, { onDisk: true, unpublished: 1 });
			await tools.reloadRefusedClose.click();
		} finally {
			await restore();
		}
	});

	test("goes straight to the clone when nothing is unpublished", async ({ sharedPage, tools, catalogPage }) => {
		await catalogPage.goto(await toolLink(sharedPage, "fragment", TOOLS.disclaimer.id));
		await expectToolsState(sharedPage, { status: "ready", unpublished: 0 });
		// A file only a fresh clone lacks: nothing else in the repository changes when it clones again.
		const marker = `${TOOLS_FOLDER}/.git/e2e-reload-marker`;
		await sharedPage.evaluate(async (path) => {
			const { wm } = await window.app!;
			await wm.current().getFileProvider().write(window.debug.intoPath(path), "marker");
		}, marker);

		await tools.reloadFromCatalogMenu();

		await expect.poll(() => readWorkspaceFile(sharedPage, marker), { timeout: CATALOG_OPEN }).toBeNull();
		await expect(tools.reloadConfirm).toHaveCount(0);
		await expectToolsState(sharedPage, { status: "ready", onDisk: true }, CATALOG_OPEN);
	});
});
