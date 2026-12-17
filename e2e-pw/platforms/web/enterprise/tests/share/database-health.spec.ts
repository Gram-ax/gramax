import { expect, type Route } from "@playwright/test";
import { enterpriseTest as test } from "../../fixtures/enterprise.fixture";
import { openCatalog, openShare, saveInvitationsButton } from "./share";

const CATALOG = "catalog-owner";
const READER = "viewer1@example.com";
const isDatabaseHealthRequest = (url: URL) => url.pathname.endsWith("/enterprise/share/notifications/enabled");

const draftReader = async (popover: Awaited<ReturnType<typeof openShare>>) => {
	const invite = popover.getByPlaceholder("Group, user or email");
	await invite.fill(READER);
	await expect(popover.getByRole("button", { name: new RegExp(READER.replaceAll(".", "\\.")) })).toBeVisible();
	await invite.press("Enter");
	await expect(popover.getByText("Not sent", { exact: true })).toBeVisible();
};

test.use({ role: "catalogOwner" });

test.describe("Share button label and the GES database", () => {
	for (const { status, label, dialog, healthchecksAfterReopen = 1 } of [
		{
			status: 204,
			label: "Send invitation",
			dialog: {
				title: "Invitations not sent",
				description:
					"You added 1 user but did not send the invitation. If you close the form, the changes will be lost.",
				cancel: "Don't send",
				confirm: "Send",
			},
		},
		{
			status: 503,
			label: "Save",
			dialog: {
				title: "Changes not saved",
				description:
					"You added 1 user but did not save the changes. If you close the form, the changes will be lost.",
				cancel: "Don't save",
				confirm: "Save",
			},
		},
		{
			status: null,
			label: "Save",
			healthchecksAfterReopen: 2,
			dialog: {
				title: "Changes not saved",
				description:
					"You added 1 user but did not save the changes. If you close the form, the changes will be lost.",
				cancel: "Don't save",
				confirm: "Save",
			},
		},
	]) {
		test(`shows ${label} when the database healthcheck ${status === null ? "fails" : `answers ${status}`}`, async ({
			newSession,
		}) => {
			const { page, signIn } = await newSession("catalogOwner");
			let healthchecks = 0;
			const answerHealthcheck = async (route: Route) => {
				healthchecks++;
				if (status === null) await route.abort("failed");
				else await route.fulfill({ status, body: "" });
			};
			await page.route(isDatabaseHealthRequest, answerHealthcheck);
			try {
				await signIn();
				await openCatalog(page, CATALOG);
				let popover = await openShare(page);
				await expect(saveInvitationsButton(popover)).toHaveCount(0);
				await draftReader(popover);
				await expect(popover.getByRole("button", { name: label, exact: true })).toBeVisible();

				await page.keyboard.press("Escape");
				const confirmation = page.getByRole("alertdialog", { name: dialog.title });
				await expect(confirmation.getByText(dialog.description, { exact: true })).toBeVisible();
				await expect(confirmation.getByRole("button", { name: dialog.confirm, exact: true })).toBeVisible();
				await confirmation.getByRole("button", { name: dialog.cancel, exact: true }).click();
				popover = await openShare(page);
				await draftReader(popover);
				await expect(popover.getByRole("button", { name: label, exact: true })).toBeVisible();
				expect(healthchecks, "only conclusive database statuses are cached").toBe(healthchecksAfterReopen);
			} finally {
				if (!page.isClosed()) await page.unroute(isDatabaseHealthRequest, answerHealthcheck);
			}
		});
	}
});
