import { expect, type Page, type Route } from "@playwright/test";
import { GIT_CALL, GIT_PUBLISH, GIT_UI } from "@utils/budgets";
import { gotoWhenReady } from "@utils/navigation";
import { ArticleEditorPom } from "@web/pom/editor.pom";
import { GitPom } from "@web/pom/git.pom";
import { publishTest } from "../fixtures/publish.fixture";
import { GesCloudPublishDialogPom } from "../pom/publishDialog.pom";
import { answerCodeSent, VERIFY_CODE_URL } from "../utils/emailCodeApi";
import { getWorkspaceGroup } from "../utils/gitlab";
import { shiftEmailCodes } from "../utils/runDatabase";

const STATUS_URL = "**/enterprise-cloud/status";
const GIT_PROXY_REQUEST = /\/info\/refs|\/git-upload-pack|\/git-receive-pack|\/info\/lfs\//;
const REPOSITORY_NAME_URL = "**/enterprise-cloud/catalog/repository-name";
const INIT_REPO_URL = "**/enterprise-cloud/config/init-repo";
const MAINTENANCE_BODY = { reason: "git-maintenance" };
// The send-code throttle remembers the owner's codes from the other specs.
const EMAIL_BLOCK_SECONDS = 15 * 60;
const SIGN_IN_UNAVAILABLE = "Sign-in is temporarily unavailable due to maintenance. Try again later";

const answerStatus = (gitMaintenance: boolean) => (route: Route) => route.fulfill({ json: { gitMaintenance } });

const answerGitUnavailable = (route: Route) => route.fulfill({ status: 503, json: MAINTENANCE_BODY });

const isGitProxyRequest = (url: URL) => GIT_PROXY_REQUEST.test(url.pathname);

const maintenanceDialog = (page: Page) => page.getByRole("dialog", { name: "Maintenance in progress" });

const withRefusedRequest = async (page: Page, url: string, body: object, run: () => Promise<void>) => {
	const context = page.context();
	const refuse = (route: Route) => route.fulfill({ status: 503, json: body });
	await context.route(url, refuse);
	try {
		await run();
	} finally {
		await context.unroute(url, refuse);
	}
};

const maintenanceAlert = (page: Page) => page.getByRole("alert").filter({ hasText: "Maintenance in progress" });

// Git runs in the wasm worker, so the routes go on the member's context: a page route does not see its requests.
// The context outlives the test, and the routes must not reach the next one.
const withGitMaintenance = async (page: Page, gitMaintenance: boolean, run: () => Promise<void>) => {
	const context = page.context();
	const status = answerStatus(gitMaintenance);
	await context.route(STATUS_URL, status);
	await context.route(isGitProxyRequest, answerGitUnavailable);
	try {
		await run();
	} finally {
		await context.unroute(STATUS_URL, status);
		await context.unroute(isGitProxyRequest, answerGitUnavailable);
	}
};

const publishNewCatalog = async (page: Page, publishCatalog: (title: string) => Promise<string>) => {
	const repositoryName = await publishCatalog(`E2E Catalog ${Date.now().toString(36)}`);
	await page.waitForURL((url) => url.pathname.includes(`/${repositoryName}/`));
	return `${await getWorkspaceGroup(page)}/${repositoryName}`;
};

const appendParagraph = async (editor: ArticleEditorPom, text: string) => {
	// After publishing, the editor node can appear before Tiptap attaches the editor to it.
	await expect(() => editor.focusAtEnd(), "the published article editor takes focus").toPass({ timeout: GIT_UI });
	await editor.press("Enter");
	await editor.type(text);
	await editor.forceSave();
};

const openPublishWithChanges = async (page: Page) => {
	const git = new GitPom(page);
	await git.openPublish();
	await expect(git.publishButton).toBeEnabled({ timeout: GIT_CALL });
	return git;
};

publishTest.describe("GES Cloud during git server maintenance", () => {
	publishTest.describe("home page", () => {
		publishTest("warns that catalog sync is unavailable", async ({ member }) => {
			const status = answerStatus(true);
			await member.page.route(STATUS_URL, status);
			try {
				await gotoWhenReady(member.page, `${member.organizationUrl}/`);

				await expect(maintenanceAlert(member.page)).toBeVisible();
				await expect(maintenanceAlert(member.page)).toContainText("Catalog sync is temporarily unavailable");
			} finally {
				await member.page.unroute(STATUS_URL, status);
			}
		});

		publishTest("shows no warning while the git server works", async ({ member }) => {
			const statusAnswered = member.page.waitForResponse((res) => res.url().endsWith("/enterprise-cloud/status"));
			await gotoWhenReady(member.page, `${member.organizationUrl}/`);

			expect(await (await statusAnswered).json()).toEqual({ gitMaintenance: false });
			await expect(maintenanceAlert(member.page)).toHaveCount(0);
		});
	});

	publishTest.describe("publishing a catalog", () => {
		// Each case publishes a catalog to the external GitLab through GES first.
		publishTest.describe.configure({ timeout: 240_000 });

		publishTest(
			"says the changes wait for the end of maintenance",
			async ({ member, createCatalog, publishCatalog }) => {
				const { catalogPage } = await createCatalog();
				await publishNewCatalog(member.page, publishCatalog);
				await appendParagraph(new ArticleEditorPom(catalogPage), "Edited during maintenance");

				const git = await openPublishWithChanges(member.page);

				await withGitMaintenance(member.page, true, async () => {
					await git.publishButton.click();

					const dialog = member.page.getByRole("dialog", { name: "Maintenance in progress" });
					await expect(dialog).toBeVisible({ timeout: GIT_PUBLISH });
					await expect(dialog).toContainText("Your changes are saved in the catalog");
				});
			},
		);

		publishTest(
			"reports an unavailable git server as a git error when there is no maintenance",
			async ({ member, createCatalog, publishCatalog }) => {
				const { catalogPage } = await createCatalog();
				await publishNewCatalog(member.page, publishCatalog);
				await appendParagraph(new ArticleEditorPom(catalogPage), "Edited while the server is down");

				const git = await openPublishWithChanges(member.page);

				await withGitMaintenance(member.page, false, async () => {
					await git.publishButton.click();

					await expect(
						member.page.getByRole("dialog", { name: "The Git storage returned an error" }),
					).toBeVisible({ timeout: GIT_PUBLISH });
					await expect(member.page.getByRole("dialog", { name: "Maintenance in progress" })).toHaveCount(0);
				});
			},
		);
	});

	publishTest.describe("publishing a new catalog", () => {
		publishTest(
			"says publication waits for the end of maintenance when the repository name is refused",
			async ({ member, createCatalog }) => {
				await createCatalog();
				const publishDialog = new GesCloudPublishDialogPom(member.page);

				await withRefusedRequest(member.page, REPOSITORY_NAME_URL, MAINTENANCE_BODY, async () => {
					await publishDialog.trigger.click();

					await expect(maintenanceDialog(member.page)).toBeVisible();
					await expect(maintenanceDialog(member.page)).toContainText("Your changes are saved in the catalog");
				});
				await expect(publishDialog.dialog).toHaveCount(0);
				await expect(publishDialog.trigger).toBeVisible();
			},
		);

		publishTest(
			"says publication waits for the end of maintenance when the repository is refused",
			async ({ member, createCatalog }) => {
				await createCatalog();
				const publishDialog = new GesCloudPublishDialogPom(member.page);
				await publishDialog.open();

				await withRefusedRequest(member.page, INIT_REPO_URL, MAINTENANCE_BODY, async () => {
					await publishDialog.titleInput.fill(`E2E Catalog ${Date.now().toString(36)}`);
					await publishDialog.publishButton.click();

					await expect(maintenanceDialog(member.page)).toBeVisible();
				});
				await expect(publishDialog.trigger).toBeVisible();
			},
		);

		publishTest(
			"reports a refused repository name as a server error when there is no maintenance",
			async ({ member, createCatalog }) => {
				await createCatalog();
				const publishDialog = new GesCloudPublishDialogPom(member.page);

				await withRefusedRequest(member.page, REPOSITORY_NAME_URL, {}, async () => {
					await publishDialog.trigger.click();

					await expect(member.page.getByRole("dialog")).toBeVisible();
				});
				await expect(maintenanceDialog(member.page)).toHaveCount(0);
				await expect(publishDialog.dialog).toHaveCount(0);
			},
		);
	});

	publishTest.describe("signing in", () => {
		publishTest(
			"lets an existing user into the organization",
			async ({ page, signIn, seedAccount: { email, organizationId }, enterOrganization }) => {
				await shiftEmailCodes(email, EMAIL_BLOCK_SECONDS + 1);
				await page.route(STATUS_URL, answerStatus(true));

				await signIn.signInWithEmail(email);

				expect(await enterOrganization()).toBe(organizationId);
				await expect(maintenanceAlert(page)).toBeVisible();
				await expect(signIn.message(SIGN_IN_UNAVAILABLE)).toHaveCount(0);
			},
		);
	});

	publishTest.describe("signing up", () => {
		publishTest("explains a refused sign-in through a provider", async ({ page, signIn }) => {
			await gotoWhenReady(page, "/?signInError=git-maintenance");

			await expect(signIn.message(SIGN_IN_UNAVAILABLE)).toBeVisible();
		});

		publishTest("explains a refused sign-up by email code", async ({ page, signIn, email }) => {
			await answerCodeSent(page);
			await signIn.requestCode(email);
			await page.route(VERIFY_CODE_URL, (route) =>
				route.fulfill({ status: 503, json: { reason: "git-maintenance" } }),
			);

			await signIn.enterCode("123456");

			await expect(signIn.message(SIGN_IN_UNAVAILABLE)).toBeVisible();
		});
	});
});
