import { randomUUID } from "node:crypto";
import { type APIRequestContext, expect, type Locator, type Page } from "@playwright/test";
import { CATALOG_OPEN, GIT_CALL } from "@utils/budgets";
import { enterpriseTest } from "../../fixtures/enterprise.fixture";
import { enableShareMail, invitationMail, openMailLink, receivedMail as receiveLetter } from "../../utils/shareMail";
import {
	changeResourceAccess,
	snapshotConfigFile,
	snapshotResourceConfig,
	withStandConfigLock,
} from "../../utils/standConfig";
import { catalogShareCards } from "../../utils/standDatabase";
import { isResourceConfigRequest, openCatalog, openShare } from "./share";

const catalog = "catalog-owner";
const resource = `gramax-test/${catalog}`;
const owner = "catalog-owner@test.com";
const employee = "editor@test.com";

async function receivedMail(request: APIRequestContext, mail: string, previous: Set<string>) {
	const letter = await receiveLetter(request, mail, catalog, previous);
	expect(letter.Subject).toContain("Catalog Owner");
	return letter.Text;
}

async function selectRole(page: Page, trigger: Locator, role: "Reader" | "Editor" | "Remove access") {
	if ((await trigger.innerText()) === role) return;
	await trigger.click();
	await page.getByRole("option", { name: new RegExp(`^${role}\\b`) }).click();
}

async function saveRoleChange(page: Page, change: () => Promise<void>) {
	const response = page.waitForResponse(
		(res) =>
			new URL(res.url()).pathname.endsWith("/enterprise/config/access/set") && res.request().method() === "POST",
	);
	await change();
	const saved = await response;
	expect(saved.ok()).toBeTruthy();
	const command = saved.request().postDataJSON().shareNotification;
	expect(command).toEqual({ eventId: expect.any(String) });
	return command.eventId as string;
}

async function send(popover: Locator) {
	await expect(popover.getByText("Not sent", { exact: true })).toHaveCount(2);
	const id = await saveRoleChange(popover.page(), () =>
		popover.getByRole("button", { name: "Send invitations", exact: true }).click(),
	);
	await expect(popover.getByText("Not sent", { exact: true })).toHaveCount(0);
	return id;
}

const test = enterpriseTest.extend<{ delivery: { recipient: Page; earlierMail: Set<string> } }>({
	delivery: async ({ newSession, request }, use) => {
		const recipient = await newSession("editor");
		await recipient.signIn();
		await withStandConfigLock(async () => {
			const restoreCatalog = await snapshotResourceConfig(resource);
			const restoreMail = await snapshotConfigFile("mail-server.yaml");
			try {
				await enableShareMail();
				const earlierMail = new Set((await invitationMail(request, employee, catalog)).map(({ ID }) => ID));
				await use({ recipient: recipient.page, earlierMail });
			} finally {
				await restoreMail();
				await restoreCatalog();
			}
		});
	},
});

test.use({ role: "catalogOwner" });

async function openInvitation(page: Page) {
	await openCatalog(page, catalog);
	return openShare(page);
}

async function checkEmployeeCard(
	page: Page,
	eventId: string,
	descriptions: string[] = [],
	title = `Catalog Owner shared “${catalog}” with you`,
	otherRecipients: string[] = [],
) {
	const cards = () => catalogShareCards(owner, resource, eventId);
	const expected = (read: boolean) =>
		[employee, ...otherRecipients].sort().map((mail) => ({ mail, read: mail === employee && read }));
	expect(await cards()).toEqual(expected(false));
	await page.getByRole("button", { name: "Account" }).click();
	await page.getByRole("menuitem", { name: "Notifications" }).click();
	const card = page.getByRole("article", { name: title, exact: true }).first();
	await expect(card).toBeVisible({ timeout: GIT_CALL });
	for (const description of descriptions) await expect(card).toContainText(description);
	await card.getByRole("button", { name: title, exact: true }).click();
	await expect.poll(cards).toEqual(expected(true));
}

test.describe.configure({ timeout: 6 * 60_000 });
test("sharing once sends a card and an email to the employee and external reader", async ({
	sharedPage,
	delivery,
	request,
}) => {
	const guest = `guest-${randomUUID()}@partner.example`;
	const popover = await openInvitation(sharedPage);
	const input = popover.getByPlaceholder("Group, user or email");
	await input.fill(employee);
	await popover.getByRole("button", { name: /editor@test\.com/i }).click();
	await selectRole(sharedPage, popover.getByRole("combobox", { name: `Role of ${employee}`, exact: true }), "Editor");
	await input.fill(guest);
	await popover.getByRole("button", { name: /Add external reader/ }).click();
	const eventId = await send(popover);
	const letter = await receiveLetter(request, employee, catalog, delivery.earlierMail);
	expect(letter.Subject).toContain("Catalog Owner");
	await receivedMail(request, guest, new Set());
	// The recipient starts on the workspace home page and has never opened this catalog.
	expect(new URL(delivery.recipient.url()).pathname).toBe("/");
	const opened = await openMailLink(delivery.recipient, letter.HTML);
	const article = opened.getByTestId("article-editor").getByRole("paragraph").first();
	const load = opened
		.getByRole("alertdialog", { name: "Load catalog?" })
		.getByRole("button", { name: "Load", exact: true });
	await expect(article.or(load)).toBeVisible({ timeout: CATALOG_OPEN });
	if (await load.isVisible()) await load.click();
	await expect(article).toBeVisible({ timeout: CATALOG_OPEN });
	await expect(article).toBeEditable();
	await expect(opened).toHaveURL(/\/gramax-test\/catalog-owner\/[^/]+\/-\//);
	await expect(opened).toHaveTitle(await sharedPage.title());
	await checkEmployeeCard(delivery.recipient, eventId, [], undefined, [guest]);
});

test("changing an existing role sends the old and new roles in the card and email", async ({
	sharedPage,
	delivery,
	request,
}) => {
	await changeResourceAccess(resource, (access) => {
		access.reader ??= {};
		access.reader.users = [...(access.reader.users ?? []), { value: employee }];
	});
	const popover = await openInvitation(sharedPage);
	const row = popover.getByRole("combobox", { name: `Role of ${employee}`, exact: true });
	await expect(row).toHaveText("Reader");
	const id = await saveRoleChange(sharedPage, () => selectRole(sharedPage, row, "Editor"));
	const text = await receivedMail(request, employee, delivery.earlierMail);
	expect(text).toContain("Ваша роль изменена с «Читатель» на «Редактор».");
	await checkEmployeeCard(
		delivery.recipient,
		id,
		["Your role changed from Reader to Editor."],
		`Catalog Owner changed access to “${catalog}”`,
	);
});

test("a catalog permission saved through the GES access API sends a card and email without a Share command", async ({
	sharedPage,
	delivery,
	request,
}) => {
	await openCatalog(sharedPage, catalog);
	const read = sharedPage.waitForResponse((response) => isResourceConfigRequest(response.url()));
	await openShare(sharedPage);
	const config = await read;
	expect(config.ok()).toBeTruthy();
	const { id: catalogId, mainBranch, mainBranchProtected, access } = await config.json();
	const saveUrl = new URL("../access/set", config.url());
	const authorization = await config.request().headerValue("authorization");
	const saved = await sharedPage.request.post(saveUrl.href, {
		headers: authorization ? { authorization } : {},
		data: {
			resources: {
				upserts: [
					{
						id: catalogId,
						mainBranch,
						mainBranchProtected,
						access: { ...access, users: [...access.users, { value: employee, role: "reader" }] },
					},
				],
			},
		},
	});
	expect(saved.ok()).toBeTruthy();
	expect(await receivedMail(request, employee, delivery.earlierMail)).toContain("Вам назначена роль «Читатель».");
	await delivery.recipient.getByRole("button", { name: "Account" }).click();
	await delivery.recipient.getByRole("menuitem", { name: "Notifications" }).click();
	const card = delivery.recipient.getByRole("article").filter({ hasText: "You were granted the Reader role." });
	await expect(card).toHaveCount(1);
});
