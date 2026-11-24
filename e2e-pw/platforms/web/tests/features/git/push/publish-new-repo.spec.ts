import { expect } from "@playwright/test";
import { GIT_CALL, GIT_PUBLISH } from "@utils/budgets";
import { getProject } from "@utils/gitlab";
import { getSourceDataFromEnv, getTestRepoInfoFromEnv } from "@utils/source";
import { gitTest as test } from "@web/fixtures/git.fixture";
import { setStorage } from "@web/utils";
import { catalogFiles, localCatalogUrl } from "../catalog-setup";

test.use({ isolated: false });
test.describe.configure({ mode: "serial" });
// Creating a repository in GitLab, cloning and pushing takes 35-55 s of the 60 s a test gets by default.
test.setTimeout(GIT_PUBLISH + GIT_CALL);

const source = getSourceDataFromEnv();
const repo = getTestRepoInfoFromEnv();

test.describe("create a repository from a catalog", () => {
	test("connecting a storage creates the repository and pushes the catalog", async ({
		catalogPage,
		sharedPage,
		tempRepoName,
	}) => {
		await catalogPage.createFileTree(sharedPage, catalogFiles(tempRepoName));
		await setStorage(sharedPage, source);

		await catalogPage.goto(localCatalogUrl(tempRepoName));

		const git = catalogPage.git();
		await expect(git.connectStorageTrigger).toBeVisible();

		await git.connectStorage({ group: repo.tempGroup, storage: source.domain });

		// A linked catalog leaves the local `/-/-/-/-/` form for the git one.
		await sharedPage.waitForURL((url) => url.pathname.startsWith(`/${repo.host}/`), { timeout: GIT_PUBLISH });

		await git.assertCurrentBranch("master");
		await git.assertNothingToPublish();

		const path = `${repo.tempGroup}/${tempRepoName}`;
		const project = await getProject(path);
		expect(project.path_with_namespace).toBe(path);
	});

	test("a repository that already exists is refused", async ({ catalogPage, sharedPage, tempRepo }) => {
		await catalogPage.createFileTree(sharedPage, catalogFiles(tempRepo.name));
		await setStorage(sharedPage, source);

		await catalogPage.goto(localCatalogUrl(tempRepo.name));

		const git = catalogPage.git();
		await git.connectStorage({ group: tempRepo.group, storage: source.domain });

		await expect(catalogPage.modal.getByText("Such a catalog already exists")).toBeVisible({ timeout: GIT_CALL });

		// Nothing was linked: the catalog is still local.
		expect(catalogPage.url).toContain(localCatalogUrl(tempRepo.name));
	});
});
