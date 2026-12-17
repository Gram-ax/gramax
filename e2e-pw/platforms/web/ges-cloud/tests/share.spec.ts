import { expect } from "@playwright/test";
import { publishTest as test } from "../fixtures/publish.fixture";
import { GesCloudPublishDialogPom } from "../pom/publishDialog.pom";
import { saveCatalogAccess } from "../utils/catalogAccess";
import { getWorkspaceGroup } from "../utils/gitlab";
import { seedMember } from "../utils/runDatabase";

test.describe("GES Cloud catalog sharing", () => {
	test("opens publishing when the catalog is not published", async ({ member, createCatalog }) => {
		await createCatalog();
		await member.page.getByRole("button", { name: "Share", exact: true }).click();

		const popover = member.page.getByRole("dialog");
		await expect(popover.getByRole("heading", { name: "Publish the catalog" })).toBeVisible();
		await popover.getByRole("button", { name: "Publish catalog", exact: true }).click();
		await expect(new GesCloudPublishDialogPom(member.page).dialog).toBeVisible();
	});

	test("shows catalog access and the article link after publication", async ({
		member,
		createCatalog,
		publishCatalog,
	}) => {
		await createCatalog();
		await publishCatalog(`E2E Catalog ${Date.now()}`);
		// Open the published catalog before checking Share so the publication navigation cannot close the popover.
		await member.page.reload();
		await member.page.getByRole("button", { name: "Share", exact: true }).click();

		const popover = member.page.getByRole("dialog");
		await expect(popover.getByPlaceholder("Invite by name or email")).toBeVisible();
		await expect(popover.getByText("Could not load catalog access information.")).toBeHidden();
		await popover.getByRole("tab", { name: "Article", exact: true }).click();
		await expect(
			popover.getByText("The article is available to everyone who has access to the catalog"),
		).toBeVisible();
		await expect(popover.getByRole("button", { name: "Copy link" })).toBeVisible();
	});

	test("remembers the export tab when reopened from the share button", async ({ member, createCatalog }) => {
		await createCatalog();
		const share = member.page.getByRole("button", { name: "Share", exact: true });
		await share.click();
		await member.page.getByRole("radio", { name: "Export", exact: true }).click();
		await expect(
			member.page.getByText(
				"Export a catalog, section, or article to PDF, DOCX, or ZIP to print it or send it as a file.",
			),
		).toBeVisible();
		await share.click();
		await share.click();
		await expect(
			member.page.getByText(
				"Export a catalog, section, or article to PDF, DOCX, or ZIP to print it or send it as a file.",
			),
		).toBeVisible();
	});

	test("clears a participant search on Escape without closing sharing", async ({
		member,
		createCatalog,
		publishCatalog,
	}) => {
		await createCatalog();
		const repositoryName = await publishCatalog(`E2E Catalog ${Date.now()}`);
		await member.page.waitForURL((url) => url.pathname.includes(`/${repositoryName}/`));
		await member.page.reload();
		await member.page.getByRole("button", { name: "Share", exact: true }).click();
		const input = member.page.getByRole("dialog").getByPlaceholder("Invite by name or email");
		await input.fill("nobody@example.com");
		await input.press("Escape");
		await expect(input).toBeVisible();
		await expect(input).toHaveValue("");
	});

	test("adds an organization member and a new email from one comma-separated input as drafts", async ({
		member,
		createCatalog,
		publishCatalog,
		disposableMembers,
		seedAccount,
	}) => {
		const suffix = Date.now();
		const email = `share-${suffix}@example.com`;
		const newEmail = `share-new-${suffix}@example.com`;
		// An alphabetical sort alone would put this saved reader above both drafts.
		const readerEmail = `a-share-reader-${suffix}@example.com`;
		disposableMembers.push(email, readerEmail);
		await seedMember(member.page, seedAccount, { email, active: true });
		await seedMember(member.page, seedAccount, { email: readerEmail, active: true });
		await createCatalog();
		const name = await publishCatalog(`E2E Catalog ${suffix}`);
		const repository = `${await getWorkspaceGroup(member.page)}/${name}`;
		expect(
			await saveCatalogAccess(member.page, repository, [
				{ email: member.email, role: "catalogOwner" },
				{ email: readerEmail, role: "reader" },
			]),
		).toBe(200);
		await member.page.getByRole("button", { name: "Share", exact: true }).click();
		const popover = member.page.getByRole("dialog");
		const roleOf = (email: string) => popover.getByRole("combobox", { name: `Role of ${email}`, exact: true });
		await expect(roleOf(readerEmail)).toBeVisible();
		const input = popover.getByPlaceholder("Invite by name or email");
		await input.fill(`${email}, ${newEmail}`);
		await expect(popover.getByRole("button", { name: new RegExp(email.replace(/[.+]/g, "\\$&")) })).toBeVisible();
		await expect(popover.getByText("Invite to the organization", { exact: true })).toBeVisible();
		await input.press("Enter");
		await expect(roleOf(email)).toBeVisible();
		await expect(roleOf(newEmail)).toBeVisible();
		await expect(popover.getByText("Not sent", { exact: true })).toHaveCount(2);

		const roles = roleOf(email).or(roleOf(newEmail)).or(roleOf(readerEmail));
		await expect(roles).toHaveCount(3);
		await expect(roles.last(), "both drafts are above the saved reader").toHaveAccessibleName(
			`Role of ${readerEmail}`,
		);
	});
});
