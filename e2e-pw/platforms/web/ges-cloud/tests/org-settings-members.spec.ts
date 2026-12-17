import { expect } from "@playwright/test";
import { GES_CLOUD_SIGN_UP, REMOTE_LIST } from "@utils/budgets";
import { gotoWhenReady } from "@utils/navigation";
import { gesCloudTest } from "../fixtures/gesCloud.fixture";
import { GesCloudMembersPom } from "../pom/members.pom";
import { GesCloudSignInPom } from "../pom/signIn.pom";
import { waitForInviteUrl, waitForSignInCode } from "../utils/mailpit";
import { seedMember } from "../utils/runDatabase";
import { excludeMembers } from "../utils/seedAccount";

const newEmail = (prefix: string) => `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@example.com`;

// Prepare the directory without sending invitations; the tests below exercise the actual invitation UI.
const membersTest = gesCloudTest.extend<Record<never, never>, { directory: { reader: string; editor: string } }>({
	directory: [
		async ({ member, seedAccount }, use) => {
			const settings = new GesCloudMembersPom(member.page);
			await settings.open();
			const reader = newEmail("reader");
			const editor = newEmail("editor");
			await seedMember(member.page, seedAccount, { email: reader });
			await seedMember(member.page, seedAccount, { email: editor, editor: true });
			try {
				await use({ reader, editor });
			} finally {
				await excludeMembers(member.page, [reader, editor]);
			}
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

	membersTest("refreshes members added from another page", async ({ member, disposableMembers }) => {
		const settings = new GesCloudMembersPom(member.page);
		await settings.open();
		// Reuse the owner's cookies but keep the current tab's list untouched.
		const otherPage = await member.page.context().newPage();
		try {
			await gotoWhenReady(otherPage, member.organizationUrl);
			const email = newEmail("refresh");
			disposableMembers.push(email);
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
		await expect(settings.emptySearchState).toBeVisible();
		await settings.searchInput.fill("");

		await expect(settings.rows).toHaveCount(count);
	});

	for (const role of ["reader", "editor"] as const) {
		membersTest(
			`invites a ${role} and keeps the invitation after a reload`,
			async ({ member, disposableMembers }) => {
				const settings = new GesCloudMembersPom(member.page);
				await settings.open();
				const email = newEmail(role);
				disposableMembers.push(email);

				await settings.invite(email, role);

				await expect(member.page.getByText("The invitation has been sent", { exact: true })).toBeVisible();
				await expect(settings.row(email).getByRole("cell", { name: "Invited", exact: true })).toBeVisible();
				await member.page.reload();
				await settings.open();
				await expect(settings.row(email)).toBeVisible();
				await expect(settings.row(email).getByText("Editor", { exact: true })).toHaveCount(
					role === "editor" ? 1 : 0,
				);
			},
		);

		membersTest(`accepts a ${role} invitation from the email`, async ({ member, page, disposableMembers }) => {
			const settings = new GesCloudMembersPom(member.page);
			await settings.open();
			const email = newEmail(`accept-${role}`);
			disposableMembers.push(email);
			await settings.invite(email, role);
			const inviteUrl = await waitForInviteUrl(email);

			await gotoWhenReady(page, inviteUrl);
			const signIn = new GesCloudSignInPom(page);
			await signIn.requestCode(email);
			// The invitation is the first email, the code is the second.
			await signIn.enterCode(await waitForSignInCode(email, 2));
			await page.waitForURL((url) => url.hostname === `${member.organizationId}.gramax.com`, {
				timeout: GES_CLOUD_SIGN_UP,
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

	membersTest("trims spaces around a valid email before inviting", async ({ member, disposableMembers }) => {
		const settings = new GesCloudMembersPom(member.page);
		await settings.open();
		const email = newEmail("trimmed");
		disposableMembers.push(email);

		await settings.invite(`  ${email}  `);

		await expect(settings.row(email).getByRole("cell", { name: "Invited", exact: true })).toBeVisible();
		await waitForInviteUrl(email);
	});
});

// This project runs sequentially; every record added to fill seats is removed by the fixture afterwards.
gesCloudTest(
	"cannot invite an editor when all editor seats are occupied",
	async ({ member: { page }, homePage: _homePage, disposableMembers }) => {
		const settings = new GesCloudMembersPom(page);
		await settings.open();
		// A reader takes no seat but replaces the owner-only empty state with the table and its seat counter.
		const reader = newEmail("reader");
		disposableMembers.push(reader);
		await settings.invite(reader);
		const seats = (await settings.seatsHeading.innerText()).match(/(\d+)\/(\d+)/);
		expect(seats).not.toBeNull();
		const occupiedSeats = Number(seats[1]);
		const maxSeats = Number(seats[2]);
		expect(maxSeats).toBeGreaterThan(occupiedSeats);

		for (let used = occupiedSeats; used < maxSeats; used++) {
			const email = newEmail("fill-seat");
			disposableMembers.push(email);
			await settings.invite(email, "editor");
			await expect(settings.seatsHeading).toHaveAccessibleName(`Editor seats ${used + 1}/${maxSeats}`);
		}
		await expect(settings.seatsHeading).toHaveAccessibleName(`Editor seats ${maxSeats}/${maxSeats}`);

		await settings.openInvite();
		await expect(settings.editorSwitch).not.toBeChecked();
		await expect(settings.editorSwitch).toBeDisabled();
		const email = newEmail("reader-at-seat-limit");
		disposableMembers.push(email);
		await settings.emailInput.fill(email);
		await expect(settings.editorSwitch).not.toBeChecked();
		await expect(settings.editorSwitch).toBeDisabled();

		// The limit prevents selecting Editor, but a reader can still be invited.
		await settings.submitInvite.click();
		await expect(settings.inviteForm).toBeHidden({ timeout: REMOTE_LIST });
		await expect(settings.row(email).getByRole("cell", { name: "Invited", exact: true })).toBeVisible();
		await expect(settings.row(email).getByText("Editor", { exact: true })).toHaveCount(0);
		await expect(settings.seatsHeading).toHaveAccessibleName(`Editor seats ${maxSeats}/${maxSeats}`);
	},
);
