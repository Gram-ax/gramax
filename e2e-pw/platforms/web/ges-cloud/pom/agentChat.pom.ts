import { expect, type Locator } from "@playwright/test";
import { AgentChatPom } from "@web/enterprise/pom/agentChat.pom";

/** One attempt inside a `toPass` loop: a property of the loop, not of the operation. */
const ONE_ATTEMPT = 2_000;

/**
 * The AI agent's chat in GES Cloud: the editor's toolbar always offers it there, and GES answers whether the
 * user may talk to the agent only when the panel opens.
 */
export class GesCloudAgentChatPom extends AgentChatPom {
	get toggle(): Locator {
		return this._page.getByRole("button", { name: "Open AI agent" });
	}

	get sendButton(): Locator {
		return this.panel.getByRole("button", { name: "Send", exact: true });
	}

	get stopButton(): Locator {
		return this.panel.getByRole("button", { name: "Cancel", exact: true });
	}

	/** The menu's button, named after the model the next message goes to. */
	modelMenu(title: string): Locator {
		return this.panel.getByRole("button", { name: title });
	}

	/** The warning above the input when GES refuses the agent to this user. */
	unavailable(title: string): Locator {
		return this.panel.getByText(title, { exact: true });
	}

	/** Opens the panel, whether or not a reloaded page brings it back open by itself. */
	async open(): Promise<void> {
		await expect(this.toggle).toBeVisible();
		await expect(async () => {
			if (!(await this.panel.isVisible())) await this.toggle.click({ timeout: ONE_ATTEMPT });
			await expect(this.panel).toBeVisible({ timeout: ONE_ATTEMPT });
		}).toPass();
	}

	async chooseModel(current: string, next: string): Promise<void> {
		await this.modelMenu(current).click();
		const item = this._page.getByRole("menuitemradio", { name: next });
		await item.click();
		await expect(item).toBeHidden();
		await expect(this.modelMenu(next)).toBeVisible();
	}

	/**
	 * Moves the reasoning slider in the menu of the chosen model to its last effort, the one `label` names. The chat
	 * redraws the menu while it settles on a model picked a moment ago, and a menu opened then closes under the
	 * slider: the whole step is retried.
	 */
	async chooseHighestReasoning(model: string, label: string): Promise<void> {
		const slider = this._page.getByRole("slider");
		await expect(async () => {
			if (!(await slider.isVisible())) await this.modelMenu(model).click({ timeout: ONE_ATTEMPT });
			await slider.press("End", { timeout: ONE_ATTEMPT });
			await expect(this.modelMenu(model)).toContainText(label, { timeout: ONE_ATTEMPT });
		}).toPass();
		await expect(async () => {
			if (await slider.isVisible()) await this._page.keyboard.press("Escape");
			await expect(slider).toBeHidden({ timeout: ONE_ATTEMPT });
		}).toPass();
	}

	async startNewChat(): Promise<void> {
		await this.panel.getByRole("button", { name: "New chat", exact: true }).click();
	}

	/** Opens a chat from the history by a piece of its title. */
	async openChat(title: string): Promise<void> {
		await this.panel.getByRole("button", { name: "Chat history", exact: true }).click();
		await this._page.getByRole("menuitem", { name: title }).click();
	}

	/**
	 * Posts a step of a conversation to GES the way the agent does, past the input the chat disables: the status
	 * shows whether GES itself lets it through to the AI server.
	 */
	async postToModel(model: string, text: string): Promise<number> {
		return this._page.evaluate(
			async ({ model, text }) => {
				const response = await fetch("/ai-agent/chat", {
					method: "POST",
					headers: { "Content-Type": "application/json" },
					body: JSON.stringify({ model, stream: true, messages: [{ role: "user", content: text }] }),
				});
				return response.status;
			},
			{ model, text },
		);
	}
}
