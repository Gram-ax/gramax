import { expect } from "@playwright/test";
import { gesCloudTest, type Member } from "../fixtures/gesCloud.fixture";
import { GesCloudOrgSettingsPom } from "../pom/orgSettings.pom";

// The worker's tests share one organization: each gives it a name of its own and reads the current one first.
const uniqueName = () => `E2E Org ${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

const openSettings = async (member: Member): Promise<{ settings: GesCloudOrgSettingsPom; name: string }> => {
	const settings = new GesCloudOrgSettingsPom(member.page);
	await settings.open();
	return { settings, name: await settings.nameInput.inputValue() };
};

gesCloudTest.describe("GES Cloud organization settings, Organization tab", () => {
	// Asking for the fixture opens the member's home page afresh, so no dialog of the previous test is left open.
	gesCloudTest.beforeEach(async ({ homePage: _homePage }) => {});

	gesCloudTest("opens on the organization's name with nothing to save", async ({ member }) => {
		const { settings, name } = await openSettings(member);

		await expect(settings.heading("Organization")).toBeVisible();
		await expect(settings.organizationSwitch).toHaveText(name);
		await expect(settings.saveButton).toBeDisabled();
	});

	gesCloudTest("shows the new name in the organization switch", async ({ member }) => {
		const { settings } = await openSettings(member);
		const newName = uniqueName();

		await settings.rename(newName);

		await expect(settings.organizationSwitch).toHaveText(newName);
	});

	gesCloudTest("keeps the new name after a reload", async ({ member }) => {
		const { settings } = await openSettings(member);
		const newName = uniqueName();
		await settings.rename(newName);

		await member.page.reload();
		await settings.open();

		await expect(settings.nameInput).toHaveValue(newName);
	});

	gesCloudTest("saves the name on Enter", async ({ member }) => {
		const { settings } = await openSettings(member);
		const newName = uniqueName();

		await settings.nameInput.fill(newName);
		await settings.nameInput.press("Enter");

		await expect(settings.saveButton).toBeDisabled();
		await expect(settings.organizationSwitch).toHaveText(newName);
	});

	gesCloudTest("does not save an empty name", async ({ member }) => {
		const { settings } = await openSettings(member);

		await settings.nameInput.fill("");

		await expect(settings.dialog.getByText("This field cannot be empty.")).toBeVisible();
		await expect(settings.saveButton).toBeDisabled();
	});

	gesCloudTest("does not save a whitespace-only name", async ({ member }) => {
		const { settings } = await openSettings(member);

		await settings.nameInput.fill("   ");

		await expect(settings.dialog.getByText("This field cannot be empty.")).toBeVisible();
		await expect(settings.saveButton).toBeDisabled();
	});

	gesCloudTest.describe("with nothing edited", () => {
		gesCloudTest("switches tabs without asking", async ({ member }) => {
			const { settings } = await openSettings(member);

			await settings.openTab("Catalogs");

			await expect(settings.heading("Catalogs")).toBeVisible();
			await expect(settings.unsavedChanges).toBeHidden();
		});

		gesCloudTest("closes without asking", async ({ member }) => {
			const { settings } = await openSettings(member);

			await member.page.keyboard.press("Escape");

			await expect(settings.dialog).toBeHidden();
			await expect(settings.unsavedChanges).toBeHidden();
		});
	});

	gesCloudTest.describe("with an edited name, on switching tabs", () => {
		gesCloudTest("stays on the tab with the edit on Cancel", async ({ member }) => {
			const { settings } = await openSettings(member);
			const newName = uniqueName();
			await settings.nameInput.fill(newName);

			await settings.openTab("Catalogs");
			await settings.answerUnsavedChanges("Cancel");

			await expect(settings.heading("Organization")).toBeVisible();
			await expect(settings.nameInput).toHaveValue(newName);
		});

		gesCloudTest("drops the edit on Don't save", async ({ member }) => {
			const { settings, name } = await openSettings(member);
			await settings.nameInput.fill(uniqueName());

			await settings.openTab("Catalogs");
			await settings.answerUnsavedChanges("Don't save");

			await expect(settings.heading("Catalogs")).toBeVisible();
			await settings.openTab("Organization");
			await expect(settings.nameInput).toHaveValue(name);
			await expect(settings.organizationSwitch).toHaveText(name);
		});

		gesCloudTest("saves the edit on Save changes", async ({ member }) => {
			const { settings } = await openSettings(member);
			const newName = uniqueName();
			await settings.nameInput.fill(newName);

			await settings.openTab("Catalogs");
			await settings.answerUnsavedChanges("Save changes");

			await expect(settings.heading("Catalogs")).toBeVisible();
			await expect(settings.organizationSwitch).toHaveText(newName);
			await settings.openTab("Organization");
			await expect(settings.nameInput).toHaveValue(newName);
		});
	});

	gesCloudTest.describe("with an edited name, on closing", () => {
		gesCloudTest("drops the edit on Don't save", async ({ member }) => {
			const { settings, name } = await openSettings(member);
			await settings.nameInput.fill(uniqueName());

			await member.page.keyboard.press("Escape");
			await settings.answerUnsavedChanges("Don't save");

			await expect(settings.dialog).toBeHidden();
			await expect(settings.organizationSwitch).toHaveText(name);
		});

		gesCloudTest("saves the edit on Save changes", async ({ member }) => {
			const { settings } = await openSettings(member);
			const newName = uniqueName();
			await settings.nameInput.fill(newName);

			await member.page.keyboard.press("Escape");
			await settings.answerUnsavedChanges("Save changes");

			await expect(settings.dialog).toBeHidden();
			await expect(settings.organizationSwitch).toHaveText(newName);
		});
	});

	gesCloudTest.describe("when the server refuses the name", () => {
		gesCloudTest.beforeEach(async ({ member }) => {
			await member.page.route("**/enterprise-cloud/organization/edit", (route) => route.fulfill({ status: 500 }));
		});

		// The worker's tests share the member's page: the refusal must not outlive this test.
		gesCloudTest.afterEach(async ({ member }) => {
			await member.page.unrouteAll({ behavior: "ignoreErrors" });
		});

		gesCloudTest("reports the failure and keeps the old name", async ({ member }) => {
			const { settings, name } = await openSettings(member);

			await settings.nameInput.fill(uniqueName());
			await settings.saveButton.click();

			await expect(
				settings.dialog.getByRole("heading", { name: "The server returned an error", exact: true }),
			).toBeVisible();
			await expect(settings.organizationSwitch).toHaveText(name);
		});
	});
});
