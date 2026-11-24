import { expect, type Page } from "@playwright/test";
import { agentTest, agentTestOptions, openAgentChat } from "./agent.fixture";
import { installAgentLlmRouteMock, uninstallAgentLlmRouteMock } from "./mocks/llmRouteMock";

agentTest.use(agentTestOptions);

const PDF = { name: "plan.pdf", type: "application/pdf", base64: btoa("%PDF-1.4 e2e") };
const PNG = {
	name: "pixel.png",
	type: "image/png",
	base64: "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
};

type PastedFile = typeof PDF;

const sendMessageWithAttachment = async (page: Page, file: PastedFile) => {
	await expect(page.getByTestId("article-scroll-container")).toBeVisible();
	await openAgentChat(page);
	const chat = page.getByRole("dialog", { name: "AI agent", exact: true });
	const input = chat.getByRole("textbox", { name: "Write a message...", exact: true });
	await input.click();

	await input.evaluate((target, { name, type, base64 }) => {
		const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
		const clipboardData = new DataTransfer();
		clipboardData.items.add(new File([bytes], name, { type }));
		target.dispatchEvent(new ClipboardEvent("paste", { clipboardData, bubbles: true, cancelable: true }));
	}, file);

	await input.fill("see attachment");
	await input.press("Enter");
	await expect(chat.getByText("E2E mock scenario complete.")).toBeVisible();
	return chat;
};

const readDownload = async (page: Page, click: () => Promise<void>) => {
	const downloadEvent = page.waitForEvent("download");
	await click();
	const download = await downloadEvent;
	const stream = await download.createReadStream();
	const chunks: Buffer[] = [];
	for await (const chunk of stream) chunks.push(chunk as Buffer);
	return { name: download.suggestedFilename(), base64: Buffer.concat(chunks).toString("base64") };
};

agentTest.describe("Agent chat attachment download", () => {
	agentTest.beforeEach(async ({ agentPage }) => {
		await installAgentLlmRouteMock(agentPage, []);
	});

	agentTest.afterEach(async ({ agentPage }) => {
		await uninstallAgentLlmRouteMock(agentPage);
	});

	agentTest("downloads a sent file from its tile", async ({ agentPage }) => {
		const chat = await sendMessageWithAttachment(agentPage, PDF);
		const tile = chat.getByText(PDF.name);
		await tile.hover();

		const file = await readDownload(agentPage, () =>
			chat.getByRole("button", { name: "Download attachment" }).click(),
		);

		expect(file).toEqual({ name: PDF.name, base64: PDF.base64 });
	});

	agentTest("downloads a sent image from its tile and from its preview", async ({ agentPage }) => {
		const chat = await sendMessageWithAttachment(agentPage, PNG);
		const image = chat.getByRole("img", { name: PNG.name });

		await agentTest.step("downloads a sent image from its tile", async () => {
			await image.hover();

			const file = await readDownload(agentPage, () =>
				chat.getByRole("button", { name: "Download attachment" }).click(),
			);

			expect.soft(file).toEqual({ name: PNG.name, base64: PNG.base64 });
		});

		await agentTest.step("downloads a sent image from its preview", async () => {
			await image.click();

			const file = await readDownload(agentPage, () =>
				agentPage.getByRole("button", { name: "Download", exact: true }).click(),
			);

			expect(file).toEqual({ name: PNG.name, base64: PNG.base64 });
		});
	});
});
