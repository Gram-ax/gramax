import { expect } from "@playwright/test";
import { GIT_CALL } from "@utils/budgets";
import { GitPom } from "@web/pom/git.pom";
import { dump, load } from "js-yaml";
import { enterpriseTest as test } from "../../fixtures/enterprise.fixture";
import {
	createRemoteBranch,
	deleteRemoteBranch,
	readConfigFile,
	reloadGesConfig,
	snapshotConfigFile,
	snapshotResourceConfig,
	withStandConfigLock,
	writeConfigFile,
} from "../../utils/standConfig";
import { loadedCard, openHome } from "../catalog-delete/catalogCards";

/**
 * A plan goes only into the catalog's protected main branch: the scheduling checkbox over the merge button shows for a request
 * into it and for no other. A branch made for the run stands in as that main branch, so the stand's own master is
 * never written to. Plans live in the server's database, which the stand needs for this spec.
 */

const CATALOG = "editor";
const RESOURCE_ID = "gramax-test/editor";
const APPROVER = "reader@test.com";

test.setTimeout(6 * 60_000);

/** The module is switched on in the GES settings, as an administrator does on the «Modules» page. */
const turnModuleOn = async () => {
	const workspace = load(await readConfigFile("workspace.yaml")) as { modules?: Record<string, boolean> };
	await writeConfigFile(
		"workspace.yaml",
		dump({ ...workspace, modules: { ...workspace.modules, scheduledPublish: true } }),
	);
};

const writeResourceConfig = (mainBranch: string | null) =>
	writeConfigFile(
		`repositories/${RESOURCE_ID}.yaml`,
		`${mainBranch ? `mainBranch: ${mainBranch}\n` : ""}access:\n  editor:\n    users:\n      - value: editor@test.com\n    gxGroups: []\n`,
	).then(reloadGesConfig);

const scenarios = [
	{ name: "offers scheduling for a request into the protected main branch", protectedMain: true, checkboxes: 1 },
	{
		name: "offers no scheduling where the catalog has no protected main branch",
		protectedMain: false,
		checkboxes: 0,
	},
];

test.describe("Scheduled publication", () => {
	for (const { name, protectedMain, checkboxes } of scenarios) {
		test(name, async ({ newSession }, testInfo) => {
			const main = `e2e-plan-${testInfo.parallelIndex}-${Date.now()}`;
			const work = `${main}-work`;

			await withStandConfigLock(async () => {
				const restoreConfig = await snapshotResourceConfig(RESOURCE_ID);
				const restoreWorkspace = await snapshotConfigFile("workspace.yaml");
				try {
					await createRemoteBranch(RESOURCE_ID, main);
					await turnModuleOn();
					await writeResourceConfig(protectedMain ? main : null);

					const editor = await newSession("editor");
					await editor.signIn();
					const git = new GitPom(editor.page);
					await openHome(editor.page, CATALOG);
					await loadedCard(editor.page, CATALOG).click();
					await git.sync();
					await git.switchBranch(main);
					await git.createBranch(work);
					// Listened for before the request exists: the panel asks the server as soon as it opens.
					const answered = editor.page.waitForResponse((r) => r.url().includes("/schedule/get"), {
						timeout: GIT_CALL,
					});
					await git.createMergeRequest(main, [APPROVER]);

					// The panel stays closed after the request is created: its button opens it.
					await editor.page.getByRole("button", { name: "Merge Request" }).click();
					const panel = editor.page.getByRole("dialog", { name: "Merge Request", exact: true });
					await expect(panel.getByRole("button", { name: "Merge branches", exact: true })).toBeVisible({
						timeout: GIT_CALL,
					});
					// The checkbox waits for the server's answer: count it only after the answer came.
					await answered;
					await expect(panel.getByRole("checkbox", { name: "Scheduled publication" })).toHaveCount(
						checkboxes,
					);
				} finally {
					await restoreWorkspace();
					await restoreConfig();
					await deleteRemoteBranch(RESOURCE_ID, work);
					await deleteRemoteBranch(RESOURCE_ID, main);
				}
			});
		});
	}
});
