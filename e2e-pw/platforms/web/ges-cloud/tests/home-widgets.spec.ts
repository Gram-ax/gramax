import { execFile } from "node:child_process";
import { join } from "node:path";
import { promisify } from "node:util";
import { expect, type Page } from "@playwright/test";
import { gesCloudTest } from "../fixtures/gesCloud.fixture";
import { openSeededAccount, seedAccountConfig } from "../utils/seedAccount";

const textId = "b1000000-0000-4000-8000-000000000001";
const htmlId = "b1000000-0000-4000-8000-000000000002";
const personalId = "b1000000-0000-4000-8000-000000000003";
const markdown = `Widget MinIO e2e text\n\n![test image](./${textId}/image.png)\n\n[file](./${textId}/file.txt)\n`;
const image = Buffer.from(
	"iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a/wAAAABJRU5ErkJggg==",
	"base64",
);
const html = "<p>Widget MinIO e2e HTML</p>";
const items = [
	{ type: "widget", widget: "content", id: textId, w: 2, h: 4, props: { title: "MinIO text" } },
	{ type: "widget", widget: "html", id: htmlId, w: 2, h: 4, props: {} },
];
const uploads = [
	{
		type: "content",
		id: textId,
		markdown,
		resources: {
			"image.png": image.toString("base64"),
			"file.txt": Buffer.from("Widget attachment bytes").toString("base64"),
		},
	},
	{ type: "html", id: htmlId, html },
];
const save = (page: Page, scope: "global" | "personal", items: unknown[], widgets: unknown[] = []) =>
	page.evaluate(
		async ({ scope, items, widgets }) => {
			const response = await fetch(
				`/enterprise-cloud/workspace/layout/${scope === "global" ? "set" : "personal/set"}`,
				{
					method: "POST",
					headers: { "Content-Type": "application/json" },
					body: JSON.stringify({ items, widgets }),
				},
			);
			return response.status;
		},
		{ scope, items, widgets },
	);
const settings = (page: Page) =>
	page.evaluate(async () => {
		const response = await fetch("/enterprise-cloud/sso/get-user-settings");
		if (!response.ok) throw new Error(`Settings HTTP ${response.status}`);
		return response.json();
	});
type StoredItem = {
	type: string;
	id?: string;
	items?: StoredItem[];
	hash?: string;
	props?: { html?: string; storage?: { hash?: string; contentKey: string; resources: Record<string, string> } };
};
const find = (layout: StoredItem[], id: string): StoredItem =>
	layout.flatMap((item) => (item.type === "section" ? item.items : [item])).find((item) => item.id === id);
/** The layouts as PostgreSQL holds them; clients never receive the object keys. */
const storedLayouts = async (): Promise<{ global: StoredItem[]; personal: StoredItem[][] }> => {
	const script = join(import.meta.dirname, "../../../../scripts/ges-cloud-widget-layout.ts");
	const account = seedAccountConfig(gesCloudTest.info().parallelIndex);
	return JSON.parse((await promisify(execFile)("bun", [script, account.organizationId])).stdout);
};

const widgetContent = (page: Page, id: string, hash: string) =>
	page.evaluate(
		async ({ id, hash }) => {
			const response = await fetch(`/enterprise-cloud/workspace/widget?${new URLSearchParams({ id, hash })}`);
			if (!response.ok) throw new Error(`Widget content HTTP ${response.status}`);
			return response.json();
		},
		{ id, hash },
	);

const textBlock = (page: Page) => page.getByRole("textbox", { name: "Text block", exact: true });

const addPersonalTextWidget = async (page: Page, text: string) => {
	await page.getByRole("button", { name: "Account", exact: true }).click();
	await page.getByRole("tab", { name: "Personal", exact: true }).click();
	await page.getByRole("menuitem", { name: "Configure personal view", exact: true }).click();
	await page.getByRole("button", { name: "Add widget", exact: true }).click();
	await page.getByRole("menuitem", { name: /Text block/ }).click();
	await expect(textBlock(page)).toBeEditable();
	await textBlock(page).fill(text);
};

const proxyControl = async (mode?: "stall" | "pass") => {
	const endpoint = process.env.GES_E2E_WIDGET_PROXY_URL;
	if (!endpoint) throw new Error("GES_E2E_WIDGET_PROXY_URL is required for storage failure tests");
	const url = new URL("/__control", endpoint);
	url.searchParams.set("organization", seedAccountConfig(gesCloudTest.info().parallelIndex).organizationId);
	if (mode) url.searchParams.set("mode", mode);
	const response = await fetch(url, {
		method: mode ? "POST" : "GET",
		headers: { "x-proxy-token": process.env.GES_E2E_WIDGET_PROXY_TOKEN ?? "" },
	});
	if (!response.ok) throw new Error(`Proxy control HTTP ${response.status}`);
	return response.json() as Promise<{ reads: number }>;
};

gesCloudTest.describe("Cloud widgets with real MinIO", () => {
	gesCloudTest.afterEach(async ({ member }) => {
		expect(await save(member.page, "global", [])).toBe(200);
		expect(await save(member.page, "personal", [])).toBe(200);
	});

	gesCloudTest(
		"stores only references in PostgreSQL and renders content in a fresh browser",
		async ({ member, browser, seedAccount }) => {
			expect(await save(member.page, "global", items, uploads)).toBe(200);
			const shared = [
				{ type: "shared-widget", id: textId },
				{ type: "shared-widget", id: htmlId },
			];
			expect(await save(member.page, "personal", shared)).toBe(200);
			const remote = await settings(member.page);
			expect(JSON.stringify(remote.workspace.layout)).not.toContain("storage");
			expect(remote.workspace).not.toHaveProperty("widgets");
			expect(find(remote.workspace.layout.items, htmlId).props).not.toHaveProperty("html");
			expect(
				await widgetContent(member.page, htmlId, find(remote.workspace.layout.items, htmlId).hash),
			).toMatchObject({ html });
			expect(
				await widgetContent(member.page, textId, find(remote.workspace.layout.items, textId).hash),
			).toMatchObject({
				id: textId,
				markdown,
				resources: {},
				resourceNames: expect.arrayContaining(["image.png", "file.txt"]),
			});
			const stored = await storedLayouts();
			expect(find(stored.global, textId).props.storage.hash).toMatch(/^[a-f0-9]{64}$/);
			expect(find(stored.global, textId).props).not.toHaveProperty("document");
			expect(find(stored.global, textId).props).not.toHaveProperty("resources");
			expect(find(stored.global, htmlId).props).not.toHaveProperty("html");
			expect(JSON.stringify(stored)).not.toContain("Widget MinIO e2e");
			const context = await browser.newContext({
				ignoreHTTPSErrors: true,
				locale: "en-US",
				proxy: gesCloudTest.info().project.use.proxy,
			});
			try {
				await context.addInitScript(() => localStorage.setItem("NO_DESKTOP", "1"));
				const page = await context.newPage();
				await openSeededAccount(page, seedAccount);
				await expect(page.getByText("Widget MinIO e2e text", { exact: true })).toBeVisible();
				await expect(
					page.frameLocator('[data-widget-card="html"] iframe').getByText("Widget MinIO e2e HTML"),
				).toBeVisible();
				await expect(page.getByRole("img", { name: "test image", exact: true })).toHaveJSProperty(
					"naturalWidth",
					1,
				);
				await page.reload();
				await expect(page.getByText("Widget MinIO e2e text", { exact: true })).toBeVisible();
			} finally {
				await context.close();
			}
		},
	);

	gesCloudTest("reuses unchanged content and isolates personal content", async ({ member }) => {
		expect(await save(member.page, "global", items, uploads)).toBe(200);
		const originalRef = find((await storedLayouts()).global, textId).props.storage;
		expect(await save(member.page, "global", [{ ...items[0], w: 3 }, items[1]], uploads)).toBe(200);
		expect(find((await storedLayouts()).global, textId).props.storage).toEqual(originalRef);
		const personal = [
			{ type: "shared-widget", id: textId },
			{ type: "widget", widget: "html", id: personalId, w: 2, h: 4, props: {} },
		];
		const personalHtml = [{ type: "html", id: personalId, html: "<p>Personal widget</p>" }];
		expect(await save(member.page, "personal", personal, personalHtml)).toBe(200);
		const stored = await storedLayouts();
		expect(find(stored.global, personalId)).toBeUndefined();
		expect(find(stored.personal.flat(), personalId).props.storage.contentKey).toContain("/personal/");
		const updated = [{ ...uploads[0], markdown: "Updated widget text" }, uploads[1]];
		expect(await save(member.page, "global", items, updated)).toBe(200);
		expect(find((await storedLayouts()).global, textId).props.storage).not.toEqual(originalRef);
		const remote = await settings(member.page);
		expect(
			await widgetContent(member.page, textId, find(remote.workspace.layout.items, textId).hash),
		).toMatchObject({ markdown: "Updated widget text" });
	});

	gesCloudTest("opens the page and reports failed writes while MinIO stalls", async ({ member, createCatalog }) => {
		gesCloudTest.setTimeout(100000);
		const proxy = process.env.GES_E2E_WIDGET_PROXY_URL;
		if (process.env.CI) expect(proxy, "CI must run storage failure coverage").toBeTruthy();
		gesCloudTest.skip(!proxy, "Start the isolated widget storage proxy");
		await createCatalog();
		expect(await save(member.page, "global", items, uploads)).toBe(200);
		const before = (await settings(member.page)).workspace.layout.items;
		const initialReads = (await proxyControl()).reads;
		const retry = member.page
			.getByRole("article", { name: "MinIO text", exact: true })
			.getByRole("button", { name: "Retry loading", exact: true });
		await proxyControl("stall");
		try {
			expect((await settings(member.page)).workspace.layout.items).toEqual(before);
			expect((await proxyControl()).reads).toBe(initialReads);
			await member.page.goto(member.organizationUrl, { waitUntil: "domcontentloaded" });
			await member.page.getByRole("button", { name: "Account", exact: true }).click();
			await member.page.getByRole("tab", { name: "Personal", exact: true }).click();
			await expect(
				member.page.getByRole("menuitem", { name: "Configure personal view", exact: true }),
			).toBeEnabled();
			await member.page.getByRole("tab", { name: "Shared", exact: true }).click();
			await member.page.keyboard.press("Escape");
			await expect(retry).toBeVisible({
				timeout: 20000,
			});
			expect(
				await save(member.page, "global", items, [
					{ ...uploads[0], markdown: "Must not be saved" },
					uploads[1],
				]),
			).toBe(503);
		} finally {
			await proxyControl("pass");
		}
		expect((await settings(member.page)).workspace.layout.items).toEqual(before);
		await retry.click();
		await expect(member.page.getByText("Widget MinIO e2e text", { exact: true })).toBeVisible();
	});

	gesCloudTest(
		"keeps the editor and draft after a failed UI save and saves after recovery",
		async ({ member, createCatalog }) => {
			// A failed write and its cleanup each have a storage request deadline.
			gesCloudTest.setTimeout(100000);
			const proxy = process.env.GES_E2E_WIDGET_PROXY_URL;
			if (process.env.CI) expect(proxy, "CI must run storage failure coverage").toBeTruthy();
			gesCloudTest.skip(!proxy, "Start the isolated widget storage proxy");
			await createCatalog();
			await member.page.goto(member.organizationUrl, { waitUntil: "domcontentloaded" });
			const before = (await settings(member.page)).workspace.layout;
			const draft = "Draft kept while MinIO stalls";
			await proxyControl("stall");
			try {
				await addPersonalTextWidget(member.page, draft);
				const editor = textBlock(member.page);
				const [failedSave] = await Promise.all([
					member.page.waitForResponse(
						(r) =>
							r.url().endsWith("/enterprise-cloud/workspace/layout/personal/set") &&
							r.request().method() === "POST",
						{ timeout: 75000 },
					),
					member.page.getByRole("button", { name: "Save", exact: true }).click(),
				]);
				expect(failedSave.status()).toBe(503);
				await expect(
					member.page.getByRole("dialog").filter({ hasText: "storage is temporarily unavailable" }),
				).toBeVisible();
				await member.page.keyboard.press("Escape");
				await expect(member.page.getByText("Editing personal view", { exact: true })).toBeVisible();
				await expect(editor).toBeEditable();
				await expect(editor).toHaveText(draft);
			} finally {
				await proxyControl("pass");
			}
			expect((await settings(member.page)).workspace.layout).toEqual(before);

			const [response] = await Promise.all([
				member.page.waitForResponse(
					(r) =>
						r.url().endsWith("/enterprise-cloud/workspace/layout/personal/set") &&
						r.request().method() === "POST",
				),
				member.page.getByRole("button", { name: "Save", exact: true }).click(),
			]);
			expect(response.status()).toBe(200);
			await expect(member.page.getByText("Editing personal view", { exact: true })).toHaveCount(0);
			await member.page.reload();
			await expect(member.page.getByText(draft, { exact: true })).toBeVisible();
		},
	);

	gesCloudTest("creates and saves a text widget through the UI", async ({ member, createCatalog }) => {
		await createCatalog();
		await member.page.goto(member.organizationUrl, { waitUntil: "domcontentloaded" });
		await expect(member.page.getByRole("button", { name: "Account", exact: true })).toBeVisible();
		await addPersonalTextWidget(member.page, "Saved through the Cloud widget UI");
		const [response] = await Promise.all([
			member.page.waitForResponse(
				(r) =>
					r.url().endsWith("/enterprise-cloud/workspace/layout/personal/set") &&
					r.request().method() === "POST",
			),
			member.page.getByRole("button", { name: "Save", exact: true }).click(),
		]);
		expect(response.status()).toBe(200);
		const { hashes } = await response.json();
		await expect(member.page.getByText("Editing personal view", { exact: true })).toHaveCount(0);
		const remote = await settings(member.page);
		const widgets = remote.workspace.layout.personal.items.flatMap((item: StoredItem) =>
			item.type === "section" ? item.items : [item],
		);
		const saved = widgets.find((widget: StoredItem) => widget.type === "widget");
		expect(saved).toBeTruthy();
		expect(hashes[saved.id]).toBe(saved.hash);
		expect(await widgetContent(member.page, saved.id, saved.hash)).toMatchObject({
			markdown: expect.stringContaining("Saved through the Cloud widget UI"),
		});
		expect(find((await storedLayouts()).personal.flat(), saved.id).props.storage.hash).toBeTruthy();
		await member.page.reload();
		await expect(member.page.getByText("Saved through the Cloud widget UI", { exact: true })).toBeVisible();
	});
});
