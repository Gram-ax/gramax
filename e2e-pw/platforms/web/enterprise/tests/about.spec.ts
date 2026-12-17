import { createHash } from "node:crypto";
import type { SmtpIssue, SystemStatus } from "@ext/enterprise/types/SystemStatus";
import { expect, type Page } from "@playwright/test";
import { enterpriseTest as test } from "../fixtures/enterprise.fixture";

const snapshot: SystemStatus = {
	staleAfterMs: 15 * 60_000,
	status: "degraded",
	components: [
		{ id: "git", status: "healthy", checkedAt: new Date().toISOString() },
		{ id: "database", status: "disabled" },
		{ id: "ai", status: "unhealthy", checkedAt: new Date().toISOString() },
		{ id: "renderer", status: "disabled" },
		{ id: "portal", status: "healthy", checkedAt: new Date().toISOString() },
		{ id: "smtp", status: "disabled" },
	],
	warnings: [],
};

test.use({ role: "workspaceOwner" });

test.afterEach(async ({ sharedPage }) => {
	await sharedPage.unroute("**/enterprise/config/system-status/get");
	await sharedPage.unroute("**/enterprise/config/mail/get");
	await sharedPage.unroute("**/enterprise/config/mail/set");
});

test("About opens License first and shows component status on the second tab", async ({ sharedPage: page }) => {
	let currentSnapshot = snapshot;
	await page.route("**/enterprise/config/system-status/get", (route) => route.fulfill({ json: currentSnapshot }));
	await page.goto("/?admin=about");
	await expect(page.getByRole("heading", { name: "About", exact: true })).toBeVisible();
	await expect(page.getByRole("tablist", { name: "About", exact: true }).getByRole("tab")).toHaveText([
		"License",
		"Status",
	]);
	await expect(page.getByRole("tab", { name: "License", exact: true })).toHaveAttribute("aria-selected", "true");
	await page.getByRole("tab", { name: "Status", exact: true }).click();
	const table = page.getByRole("table", { name: "Component status", exact: true });
	await expect(table.getByRole("row")).toHaveCount(7);
	await expect(table.getByRole("row", { name: /AI.*Unavailable/ })).toBeVisible();
	const help = page.getByRole("img", { name: "About: AI", exact: true });
	await help.hover();
	await expect(page.getByRole("tooltip")).toContainText("AI agent");
	await help.press("Escape");
	await expect(page.getByRole("tooltip")).toBeHidden();
	await expect(page.getByRole("link", { name: "documentation", exact: true })).toHaveAttribute(
		"href",
		/\/docs\/en\//,
	);
	currentSnapshot = {
		...snapshot,
		status: "healthy",
		components: snapshot.components.map((component) =>
			component.id === "ai" ? { ...component, status: "healthy" } : component,
		),
	};
	await page.getByRole("tab", { name: "License", exact: true }).click();
	await page.getByRole("tab", { name: "Status", exact: true }).click();
	await expect(table.getByRole("row", { name: /AI.*Operational/ })).toBeVisible();
});

test("a failed status request leaves the license tab usable", async ({ sharedPage: page }) => {
	await page.route("**/enterprise/config/system-status/get", (route) => route.fulfill({ status: 503, json: {} }));
	await page.goto("/?admin=about");
	await page.getByRole("tab", { name: "Status", exact: true }).click();
	await expect(page.getByText("Could not load system status", { exact: true })).toBeVisible();
	await page.getByRole("tab", { name: "License", exact: true }).click();
	await expect(page.getByRole("tabpanel", { name: "License", exact: true })).toBeVisible();
});

test("existing license links open the license tab of About", async ({ sharedPage: page }) => {
	await page.goto("/?admin=license");
	await expect(page.getByRole("heading", { name: "About", exact: true })).toBeVisible();
	await expect(page.getByRole("tab", { name: "License", exact: true })).toHaveAttribute("aria-selected", "true");
});

test.describe("SMTP settings diagnostics", () => {
	const emptyMail = () => ({ sender: "", smtp: { host: "", port: 587, user: "", password: "" } });
	const configuredMail = () => ({
		sender: "sender@example.com",
		smtp: { host: "smtp.example.com", port: 587, user: "user", password: "password" },
	});
	let mail: import("@ext/enterprise/logic/mailSettings").StoredMailSettings | false | 0 | null = emptyMail();
	let smtpStatus: "healthy" | "unhealthy";
	let smtpIssue: SmtpIssue | undefined;

	test.beforeEach(async ({ sharedPage: page }) => {
		mail = emptyMail();
		smtpStatus = "healthy";
		smtpIssue = undefined;
		await page.route("**/enterprise/config/mail/get", (route) => {
			// Match the GES response to revalidation so opening Mail again keeps the existing form values.
			const body = JSON.stringify(mail);
			const etag = `"${createHash("sha256").update(body).digest("hex")}"`;
			if (route.request().headers()["if-none-match"] === etag)
				return route.fulfill({ status: 304, headers: { etag } });
			return route.fulfill({ contentType: "application/json", headers: { etag }, body });
		});
		await page.route("**/enterprise/config/mail/set", async (route) => {
			mail = route.request().postDataJSON();
			await route.fulfill({ status: 200, body: "OK" });
		});
		await page.route("**/enterprise/config/system-status/get", (route) => {
			const invalidDocument = mail === false || mail === 0;
			const stored = typeof mail === "object" ? mail : undefined;
			return route.fulfill({
				json: {
					...snapshot,
					components: snapshot.components.map((component) => {
						if (component.id !== "smtp" || (!invalidDocument && !stored?.smtp?.host)) return component;
						return {
							...component,
							status: invalidDocument ? "unhealthy" : smtpStatus,
							issue: invalidDocument ? "configuration" : smtpIssue,
							checkedAt: new Date().toISOString(),
						};
					}),
				},
			});
		});
	});

	const openStatus = async (page: Page) => {
		await page.getByRole("button", { name: "About", exact: true }).click();
		await page.getByRole("tab", { name: "Status", exact: true }).click();
	};
	const smtpRow = (page: Page) =>
		page.getByRole("table", { name: "Component status" }).getByRole("row", { name: /Mail server/ });
	const save = async (page: Page, host: string) => {
		await page.getByRole("button", { name: "Mail server", exact: true }).click();
		await page.getByRole("textbox", { name: "Sender address", exact: true }).fill(host ? "sender@example.com" : "");
		await page.getByRole("textbox", { name: "Server address", exact: true }).fill(host);
		await page.getByRole("button", { name: "Save", exact: true }).click();
		await expect(page.getByRole("button", { name: "Save", exact: true })).toBeDisabled();
	};

	test("keeps the SMTP row through configuration, failure, recovery and clearing", async ({ sharedPage: page }) => {
		await page.goto("/?admin=about");
		await page.getByRole("tab", { name: "Status", exact: true }).click();
		const row = smtpRow(page);
		await expect(row).toContainText("Not configured");
		await expect(row.getByRole("cell").last()).toHaveText("—");
		await save(page, "smtp.example.com");
		await openStatus(page);
		await expect(row).toContainText("Operational");
		await row.getByRole("img", { name: "About: Mail server" }).hover();
		await expect(page.getByRole("tooltip")).toContainText("sign-in codes");
		await page.keyboard.press("Escape");
		for (const status of ["unhealthy", "healthy"] as const) {
			smtpStatus = status;
			await page.getByRole("tab", { name: "License", exact: true }).click();
			await page.getByRole("tab", { name: "Status", exact: true }).click();
			await expect(row).toContainText(status === "healthy" ? "Operational" : "Unavailable");
		}
		await save(page, "");
		await openStatus(page);
		await expect(row).toContainText("Not configured");
		await expect(row.getByRole("cell").last()).toHaveText("—");
	});

	test("marks invalid mail fields and prevents saving", async ({ sharedPage: page }) => {
		await page.goto("/?admin=mail");
		await page.getByRole("textbox", { name: "Sender address", exact: true }).fill("not-an-email");
		await page.getByRole("textbox", { name: "Server address", exact: true }).fill("https://smtp.example.com");
		await page.getByRole("spinbutton", { name: "Port", exact: true }).fill("65536");
		await page.getByRole("textbox", { name: "Login", exact: true }).fill("user");
		await expect(page.getByRole("textbox", { name: "Sender address", exact: true })).toHaveAttribute(
			"aria-invalid",
			"true",
		);
		await expect(page.getByRole("textbox", { name: "Server address", exact: true })).toHaveAttribute(
			"aria-invalid",
			"true",
		);
		await expect(page.getByText("Enter a whole number from 1 to 65535.", { exact: true })).toBeVisible();
		await expect(page.getByText("Enter the password for the supplied login.", { exact: true })).toBeVisible();
		await expect(page.getByRole("button", { name: "Save", exact: true })).toBeDisabled();
		await page.getByRole("textbox", { name: "Sender address", exact: true }).fill("");
		await page.getByRole("textbox", { name: "Server address", exact: true }).fill("");
		await page.getByRole("spinbutton", { name: "Port", exact: true }).fill("587");
		await page.getByRole("textbox", { name: "Login", exact: true }).fill("");
	});

	test("opens and repairs a saved configuration without an SMTP section", async ({ sharedPage: page }) => {
		mail = { sender: "sender@example.com" };
		await page.goto("/?admin=mail");
		const host = page.getByRole("textbox", { name: "Server address", exact: true });
		const port = page.getByRole("spinbutton", { name: "Port", exact: true });
		await expect(page.getByRole("textbox", { name: "Sender address", exact: true })).toHaveValue(
			"sender@example.com",
		);
		await expect(host).toHaveAttribute("aria-invalid", "true");
		await expect(port).toHaveAttribute("aria-invalid", "true");
		await expect(page.getByRole("button", { name: "Save", exact: true })).toBeDisabled();
		await host.fill("smtp.example.com");
		await port.fill("587");
		await page.getByRole("button", { name: "Save", exact: true }).click();
		await expect(page.getByRole("button", { name: "Save", exact: true })).toBeDisabled();
		await expect(page.getByRole("status").filter({ hasText: "Operational" })).toBeHidden();
		await expect(page.getByRole("alert")).toBeHidden();
	});

	for (const document of [false, 0] as const) {
		test(`opens and repairs the whole mail document ${document}`, async ({ sharedPage: page }) => {
			mail = document;
			await page.goto("/?admin=mail");
			const sender = page.getByRole("textbox", { name: "Sender address", exact: true });
			const host = page.getByRole("textbox", { name: "Server address", exact: true });
			const port = page.getByRole("spinbutton", { name: "Port", exact: true });
			for (const field of [sender, host, port]) await expect(field).toHaveAttribute("aria-invalid", "true");
			await expect(page.getByRole("button", { name: "Save", exact: true })).toBeDisabled();
			await openStatus(page);
			await expect(smtpRow(page)).toContainText("Invalid settings");
			await page.getByRole("button", { name: "Mail server", exact: true }).click();
			await sender.fill("sender@example.com");
			await host.fill("smtp.example.com");
			await port.fill("587");
			await page.getByRole("button", { name: "Save", exact: true }).click();
			await expect(page.getByRole("button", { name: "Save", exact: true })).toBeDisabled();
			await expect(page.getByRole("status").filter({ hasText: "Operational" })).toBeHidden();
			await expect(page.getByRole("alert")).toBeHidden();
		});
	}

	test("opens absent mail settings as an editable unconfigured form", async ({ sharedPage: page }) => {
		mail = null;
		await page.goto("/?admin=mail");
		await expect(page.getByRole("textbox", { name: "Sender address", exact: true })).toHaveValue("");
		await expect(page.getByRole("textbox", { name: "Server address", exact: true })).toHaveValue("");
		await expect(page.getByRole("spinbutton", { name: "Port", exact: true })).toHaveValue("587");
		await expect(page.getByRole("status").filter({ hasText: "Not configured" })).toBeHidden();
		await expect(page.getByRole("alert")).toBeHidden();
	});

	for (const field of ["sender", "host", "user"] as const) {
		test(`allows correcting a stored ${field} of the wrong type`, async ({ sharedPage: page }) => {
			mail = configuredMail();
			if (field === "sender") mail.sender = 123;
			else mail.smtp[field] = 123;
			await page.goto("/?admin=mail");
			const label = { sender: "Sender address", host: "Server address", user: "Login" }[field];
			const input = page.getByRole("textbox", { name: label, exact: true });
			await expect(input).toHaveAttribute("aria-invalid", "true");
			await expect(page.getByRole("button", { name: "Save", exact: true })).toBeDisabled();
			await input.fill({ sender: "sender@example.com", host: "smtp.example.com", user: "user" }[field]);
			await page.getByRole("button", { name: "Save", exact: true }).click();
			await expect(page.getByRole("button", { name: "Save", exact: true })).toBeDisabled();
			await expect(input).toHaveAttribute("aria-invalid", "false");
		});
	}

	test("leaves saving after a lost POST response and reloads the settings that the server applied", async ({
		sharedPage: page,
	}) => {
		mail = configuredMail();
		await page.goto("/?admin=mail");
		let saves = 0;
		await page.route("**/enterprise/config/mail/set", (route) => {
			mail = route.request().postDataJSON();
			saves++;
		});
		const host = page.getByRole("textbox", { name: "Server address", exact: true });
		await host.fill("changed.smtp.example.com");
		await page.getByRole("button", { name: "Save", exact: true }).click();
		await expect.poll(() => saves).toBe(1);
		await expect(page.getByText("Save not confirmed", { exact: true }).first()).toBeVisible({ timeout: 20_000 });
		await page.getByText("Save not confirmed", { exact: true }).click();
		const error = page.getByRole("dialog", { name: "Save not confirmed", exact: true });
		await expect(error).toContainText("The server may have saved the changes");
		await error.press("Escape");
		await expect(page.getByRole("button", { name: "Save", exact: true })).toBeEnabled();
		expect(saves).toBe(1);
		await page.goto("/?admin=mail");
		await expect(host).toHaveValue("changed.smtp.example.com");
		await expect(page.getByRole("button", { name: "Save", exact: true })).toBeDisabled();
	});

	for (const [issue, title] of [
		["authentication", "Authentication failed"],
		["server", "SMTP server error"],
		["connection", "Connection failed"],
		["tls", "TLS failed"],
		["timeout", "Check timed out"],
	] as const) {
		test(`shows ${issue} failures in mail settings and About`, async ({ sharedPage: page }) => {
			mail = configuredMail();
			smtpStatus = "unhealthy";
			smtpIssue = issue;
			await page.goto("/?admin=mail");
			await expect(page.getByRole("alert")).toContainText(title);
			await openStatus(page);
			await expect(smtpRow(page)).toContainText(title);
		});
	}

	test("hides the previous failure while editing valid new credentials", async ({ sharedPage: page }) => {
		mail = configuredMail();
		smtpStatus = "unhealthy";
		smtpIssue = "authentication";
		await page.goto("/?admin=mail");
		await expect(page.getByRole("alert")).toContainText("Authentication failed");
		await page.getByLabel("Password", { exact: true }).fill("changed-password");
		await expect(page.getByRole("alert")).toBeHidden();
		await expect(
			page.getByText("Save changes to check the connection with the new settings.", { exact: true }),
		).toBeVisible();
		await page.getByLabel("Password", { exact: true }).fill("password");
	});
});
