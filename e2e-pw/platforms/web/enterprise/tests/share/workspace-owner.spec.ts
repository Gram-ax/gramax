import { expect } from "@playwright/test";
import { load } from "js-yaml";
import { enterpriseTest as test } from "../../fixtures/enterprise.fixture";
import {
	readConfigFile,
	snapshotConfigFile,
	snapshotResourceConfig,
	withStandConfigLock,
} from "../../utils/standConfig";
import { openCatalog, openShare, saveInvitationsButton } from "./share";

const CATALOG = "catalog-owner";
const RESOURCE_ID = `gramax-test/${CATALOG}`;
/** A member of a Gramax group with no editor license. */
const NEW_EDITOR = "viewer2@sample.org";

type AccessEntries = { users?: { value: string }[]; group?: { value: string }[] };

const catalogEditors = async () => {
	const config = load(await readConfigFile(`repositories/${RESOURCE_ID}.yaml`)) as {
		access?: { editor?: AccessEntries };
	};
	const editor = config.access?.editor;
	return [...(editor?.users ?? []), ...(editor?.group ?? [])].map(({ value }) => value);
};

const licensedEditors = async () =>
	((load(await readConfigFile("editors.yaml")) as { editors?: string[] }).editors ?? []).map((email) =>
		email.toLowerCase(),
	);

test.use({ role: "workspaceOwner" });

test.describe("Sharing a GES catalog by the workspace owner", () => {
	test("makes a member without an editor license a catalog editor and gives them a license", async ({
		sharedPage,
	}) => {
		// Another worker's restore of the same files would take back what this test grants.
		test.setTimeout(6 * 60_000);
		await withStandConfigLock(async () => {
			const restoreCatalog = await snapshotResourceConfig(RESOURCE_ID);
			const restoreEditors = await snapshotConfigFile("editors.yaml");
			try {
				expect(await licensedEditors(), "the member starts without an editor license").not.toContain(
					NEW_EDITOR,
				);
				await openCatalog(sharedPage, CATALOG);

				const popover = await openShare(sharedPage);
				await expect(
					popover.getByRole("button", { name: "Workspace user settings", exact: true }),
				).toBeVisible();
				const invite = popover.getByPlaceholder("Group, user or email");
				await invite.fill(NEW_EDITOR);
				await expect(
					popover.getByRole("button", { name: new RegExp(NEW_EDITOR.replaceAll(".", "\\.")) }),
				).toBeVisible();
				await invite.press("Enter");
				await expect(popover.getByText("Not sent", { exact: true })).toBeVisible();
				await saveInvitationsButton(popover).click();
				await expect(popover.getByText("Not sent", { exact: true })).toHaveCount(0);

				await expect
					.poll(catalogEditors, { message: "GES writes the member into the catalog's editors" })
					.toContain(NEW_EDITOR);
				await expect
					.poll(licensedEditors, { message: "GES gives the member an editor license" })
					.toContain(NEW_EDITOR);
				await sharedPage.keyboard.press("Escape");
			} finally {
				await restoreEditors();
				await restoreCatalog();
			}
		});
	});
});
