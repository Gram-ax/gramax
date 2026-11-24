import { expect } from "@playwright/test";
import { REMOTE_LIST } from "@utils/budgets";
import { gotoWhenReady } from "@utils/navigation";
import { gesCloudTest } from "../fixtures/gesCloud.fixture";
import { GesCloudMembersPom } from "../pom/members.pom";
import { GesCloudSignInPom } from "../pom/signIn.pom";
import { waitForInviteUrl, waitForSignInCode } from "../utils/mailpit";

const newEmail = (prefix: string) => `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@example.com`;

// A worker shares its organization; seed through the same UI as an owner and use unique emails for later invites.
const membersTest = gesCloudTest.extend<Record<never, never>, { directory: { reader: string; editor: string } }>({
	directory: [
		async ({ member }, use) => {
			const settings = new GesCloudMembersPom(member.page);
			await settings.open();
			const reader = newEmail("reader");
			const editor = newEmail("editor");
			await settings.invite(reader);
			await settings.invite(editor, "editor");
			await use({ reader, editor });
		},
		{ scope: "worker" },
	],
});

membersTest.describe("GES Cloud organization settings, Users tab", () => {
	// Keep this file in one worker, without making later tests depend on an earlier test's success.
	membersTest.describe.configure({ mode: "default" });
	membersTest.beforeEach(async ({ directory: _directory, homePage: _homePage }) => {});

	membersTest("lists active members and invitations with their roles", async ({ member, directory }) => {
		const settings = new GesCloudMembersPom(member.page);
		await settings.open();

		for (const name of ["Email", "Name", "Status"]) {
			await expect(settings.table.getByRole("columnheader", { name, exact: true })).toBeVisible();
		}
		await expect(settings.row(member.email).getByRole("cell", { name: "Active", exact: true })).toBeVisible();
		// Email sign-in uses the email as the member's display name, so both columns contain it.
		await expect(settings.row(member.email).getByRole("cell", { name: member.email, exact: true })).toHaveCount(2);
		await expect(settings.row(member.email).getByText("Owner", { exact: true })).toBeVisible();
		await expect(settings.row(member.email).getByText("Editor", { exact: true })).toBeVisible();
		for (const email of [directory.reader, directory.editor]) {
			await expect(settings.row(email).getByRole("cell", { name: "Invited", exact: true })).toBeVisible();
		}
		await expect(settings.row(directory.editor).getByText("Editor", { exact: true })).toBeVisible();
		await expect(settings.row(directory.reader).getByText("Editor", { exact: true })).toHaveCount(0);
	});

	membersTest("shows the total number of members and occupied editor seats", async ({ member }) => {
		const settings = new GesCloudMembersPom(member.page);
		await settings.open();
		const count = await settings.rows.count();
		await expect(settings.dialog.getByRole("heading", { name: `Users ${count}`, exact: true })).toBeVisible();
		const editors = await settings.rows.filter({ has: member.page.getByText("Editor", { exact: true }) }).count();
		await expect(
			settings.dialog.getByRole("heading", { name: new RegExp(`^Editor seats ${editors}/[1-9]\\d*$`) }),
		).toBeVisible();
	});

	membersTest("refreshes members added from another page", async ({ member }) => {
		const settings = new GesCloudMembersPom(member.page);
		await settings.open();
		// Reuse the owner's cookies but keep the current tab's list untouched.
		const otherPage = await member.page.context().newPage();
		try {
			await gotoWhenReady(otherPage, member.organizationUrl);
			const email = newEmail("refresh");
			const otherSettings = new GesCloudMembersPom(otherPage);
			await otherSettings.open();
			await otherSettings.invite(email);
			await expect(settings.row(email)).toHaveCount(0);

			await settings.refresh();

			await expect(settings.row(email)).toBeVisible();
		} finally {
			await otherPage.close();
		}
	});

	membersTest("finds invitations by part of their email regardless of case", async ({ member, directory }) => {
		const settings = new GesCloudMembersPom(member.page);
		await settings.open();

		await settings.searchInput.fill(directory.reader.split("@")[0].toUpperCase());

		await expect(settings.rows).toHaveCount(1);
		await expect(settings.row(directory.reader)).toBeVisible();
	});

	membersTest("finds an active member by email", async ({ member }) => {
		const settings = new GesCloudMembersPom(member.page);
		await settings.open();

		await settings.searchInput.fill(member.email);

		await expect(settings.rows).toHaveCount(1);
		await expect(settings.row(member.email)).toBeVisible();
	});

	membersTest("shows an empty search result and restores all members when cleared", async ({ member }) => {
		const settings = new GesCloudMembersPom(member.page);
		await settings.open();
		const count = await settings.rows.count();

		await settings.searchInput.fill("no-such-member");
		await expect(settings.rows).toHaveCount(0);
		await expect(settings.table.getByText("Empty", { exact: true })).toBeVisible();
		await settings.searchInput.fill("");

		await expect(settings.rows).toHaveCount(count);
	});

	for (const role of ["reader", "editor"] as const) {
		membersTest(`invites a ${role} and keeps the invitation after a reload`, async ({ member }) => {
			const settings = new GesCloudMembersPom(member.page);
			await settings.open();
			const email = newEmail(role);

			await settings.invite(email, role);

			await expect(member.page.getByText("The invitation has been sent", { exact: true })).toBeVisible();
			await expect(settings.row(email).getByRole("cell", { name: "Invited", exact: true })).toBeVisible();
			await member.page.reload();
			await settings.open();
			await expect(settings.row(email)).toBeVisible();
			await expect(settings.row(email).getByText("Editor", { exact: true })).toHaveCount(
				role === "editor" ? 1 : 0,
			);
		});

		membersTest(`accepts a ${role} invitation from the email`, async ({ member, page }) => {
			const settings = new GesCloudMembersPom(member.page);
			await settings.open();
			const email = newEmail(`accept-${role}`);
			await settings.invite(email, role);
			const inviteUrl = await waitForInviteUrl(email);

			await gotoWhenReady(page, inviteUrl);
			const signIn = new GesCloudSignInPom(page);
			await signIn.requestCode(email);
			// The invitation is the first email, the code is the second.
			await signIn.enterCode(await waitForSignInCode(email, 2));
			await page.waitForURL((url) => url.hostname === `${member.organizationId}.gramax.com`, {
				timeout: REMOTE_LIST,
			});
			await expect(signIn.continueWithEmailButton).toHaveCount(0);

			await settings.refresh();
			await expect(settings.row(email).getByRole("cell", { name: "Active", exact: true })).toBeVisible();
			await expect(settings.row(email).getByText("Editor", { exact: true })).toHaveCount(
				role === "editor" ? 1 : 0,
			);
		});
	}

	const invalidEmails = [
		{ title: "an empty email", value: "", error: "Specify an email" },
		{ title: "a whitespace-only email", value: "   ", error: "Specify an email" },
		{ title: "an invalid email", value: "not-an-email", error: "Invalid email format" },
	];
	for (const { title, value, error } of invalidEmails) {
		membersTest(`does not invite with ${title}`, async ({ member }) => {
			const settings = new GesCloudMembersPom(member.page);
			await settings.open();
			await settings.openInvite();
			let requests = 0;
			const onRequest = (request: import("@playwright/test").Request) => {
				if (new URL(request.url()).pathname === "/enterprise-cloud/organization/members/invite") requests++;
			};
			member.page.on("request", onRequest);
			try {
				await settings.emailInput.fill(value);
				await settings.submitInvite.click();
				await expect(settings.inviteForm.getByText(error, { exact: true })).toBeVisible();
				expect(requests).toBe(0);
			} finally {
				member.page.off("request", onRequest);
			}
		});
	}

	for (const kind of ["active member", "pending invitation"] as const) {
		membersTest(`rejects the email of an existing ${kind}`, async ({ member, directory }) => {
			const settings = new GesCloudMembersPom(member.page);
			await settings.open();
			await settings.openInvite();
			await settings.emailInput.fill(kind === "active member" ? member.email : directory.reader);

			await settings.submitInvite.click();

			await expect(
				settings.inviteForm.getByText("A user with this email already exists.", { exact: true }),
			).toBeVisible();
		});
	}

	membersTest("trims spaces around a valid email before inviting", async ({ member }) => {
		const settings = new GesCloudMembersPom(member.page);
		await settings.open();
		const email = newEmail("trimmed");

		await settings.invite(`  ${email}  `);

		await expect(settings.row(email).getByRole("cell", { name: "Invited", exact: true })).toBeVisible();
		await waitForInviteUrl(email);
	});
});

// Filling every seat must not consume the editor seats of the other tests' shared organization.
gesCloudTest("cannot invite an editor when all editor seats are occupied", async ({ page, signUp }) => {
	await signUp();
	const settings = new GesCloudMembersPom(page);
	await settings.open();
	const seatsHeading = settings.dialog.getByRole("heading", { name: /^Editor seats / });
	const seats = (await seatsHeading.innerText()).match(/(\d+)\/(\d+)/);
	expect(seats).not.toBeNull();
	const occupiedSeats = Number(seats[1]);
	const maxSeats = Number(seats[2]);
	expect(maxSeats).toBeGreaterThan(occupiedSeats);

	for (let used = occupiedSeats; used < maxSeats; used++) {
		await settings.invite(newEmail("fill-seat"), "editor");
		await expect(seatsHeading).toHaveAccessibleName(`Editor seats ${used + 1}/${maxSeats}`);
	}
	await expect(seatsHeading).toHaveAccessibleName(`Editor seats ${maxSeats}/${maxSeats}`);

	await settings.openInvite();
	await expect(settings.editorSwitch).not.toBeChecked();
	await expect(settings.editorSwitch).toBeDisabled();
	const email = newEmail("reader-at-seat-limit");
	await settings.emailInput.fill(email);
	await expect(settings.editorSwitch).not.toBeChecked();
	await expect(settings.editorSwitch).toBeDisabled();

	// The limit prevents selecting Editor, but a reader can still be invited.
	await settings.submitInvite.click();
	await expect(settings.inviteForm).toBeHidden({ timeout: REMOTE_LIST });
	await expect(settings.row(email).getByRole("cell", { name: "Invited", exact: true })).toBeVisible();
	await expect(settings.row(email).getByText("Editor", { exact: true })).toHaveCount(0);
	await expect(seatsHeading).toHaveAccessibleName(`Editor seats ${maxSeats}/${maxSeats}`);
});
