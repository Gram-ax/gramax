import { expect } from "@playwright/test";
import { agentTest, agentTestOptions, openAgentChat } from "./agent.fixture";

agentTest.use(agentTestOptions);

const FILE_NAME = "plan.pdf";

agentTest.describe("Agent chat paste", () => {
	agentTest(
		"attaches a pasted non-image file when the chat panel, not the input, has focus",
		async ({ agentPage }) => {
			await expect(agentPage.getByTestId("article-scroll-container")).toBeVisible();

			await openAgentChat(agentPage);
			const chat = agentPage.locator('[data-floating-panel-id="agent-chat"]');
			const input = chat.getByRole("textbox");
			// The article's editor takes the focus when it has loaded, which may be after the chat opened.
			await input.focus();
			await expect(input).toBeFocused();

			await expect(async () => {
				await chat.getByText("How can I help?").click();
				const pastedOutsideInput = await agentPage.evaluate((name) => {
					const target = document.activeElement;
					if (!target || target.tagName === "TEXTAREA") return false;
					const clipboardData = new DataTransfer();
					clipboardData.items.add(new File(["%PDF-1.4"], name, { type: "application/pdf" }));
					target.dispatchEvent(
						new ClipboardEvent("paste", { clipboardData, bubbles: true, cancelable: true }),
					);
					return true;
				}, FILE_NAME);
				expect(pastedOutsideInput, "paste goes to the panel, not the input").toBe(true);
			}).toPass();

			await expect(chat.getByText(FILE_NAME)).toBeVisible();
			await expect(input).toHaveValue("");
		},
	);
});
