import { type APIRequestContext, expect, type Page } from "@playwright/test";
import { MAIL_DELIVERY } from "@utils/budgets";
import { env } from "@utils/utils";
import { stringify } from "yaml";
import { reloadGesConfig, writeConfigFile } from "./standConfig";

export async function enableShareMail() {
	await writeConfigFile(
		"mail-server.yaml",
		stringify({
			sender: "share@example.test",
			notificationChannel: "app-and-mail",
			smtp: {
				host: "127.0.0.1",
				port: Number(env.optional("GES_E2E_SMTP_PORT") ?? 1025),
				user: "",
				password: "",
			},
		}),
	);
	await reloadGesConfig();
}

export async function invitationMail(request: APIRequestContext, mail: string, subject: string) {
	const query = encodeURIComponent(`to:"${mail}" subject:"${subject}"`);
	const response = await request.get(`${env("GES_E2E_MAILPIT_URL")}/api/v1/search?query=${query}`);
	expect(response.ok()).toBeTruthy();
	return (await response.json()).messages as { ID: string }[];
}

export async function receivedMail(
	request: APIRequestContext,
	mail: string,
	subject: string,
	previous = new Set<string>(),
) {
	const fresh = async () => (await invitationMail(request, mail, subject)).filter(({ ID }) => !previous.has(ID));
	await expect.poll(async () => (await fresh()).length, { timeout: MAIL_DELIVERY }).toBe(1);
	const [message] = await fresh();
	const response = await request.get(`${env("GES_E2E_MAILPIT_URL")}/api/v1/message/${message.ID}`);
	expect(response.ok()).toBeTruthy();
	const letter = await response.json();
	expect(letter.To.map((recipient: { Address: string }) => recipient.Address)).toEqual([mail]);
	expect(letter.Subject).toContain(subject);
	return letter as { Text: string; HTML: string; Subject: string };
}

export async function openMailLink(page: Page, html: string) {
	const message = await page.context().newPage();
	try {
		await message.setContent(html);
		const link = message.getByRole("link", { name: "Открыть", exact: true });
		await expect(link).toHaveCount(1);
		const [destination] = await Promise.all([message.waitForEvent("popup"), link.click()]);
		return destination;
	} finally {
		await message.close();
	}
}
