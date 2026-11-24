import { expect, type Locator, type Page } from "@playwright/test";
import { evaluateOnApp } from "@utils/app";
import { HOVER_REVEAL } from "@utils/budgets";
import { ToolsPickerPom } from "./workspaceTools.pom";

/** One attempt inside a `toPass` loop: a property of the loop, not of the operation. */
const ONE_ATTEMPT = 2_000;

type UserMessage = { type: "user_message"; content: string; useSkill?: string; useSkillWorkspaceId?: string };

/** The AI agent's chat panel: its input, the «+» menu with the skills submenu, and the tag of the attached skill. */
export class AgentChatPom {
	constructor(protected _page: Page) {}

	get panel(): Locator {
		return this._page.getByRole("dialog", { name: "AI agent" });
	}

	get input(): Locator {
		return this.panel.getByPlaceholder("Write a message...");
	}

	/** The attached skill under the input: a tag named after the skill. */
	skillTag(title: string): Locator {
		return this.panel.getByRole("button", { name: title, exact: true });
	}

	/**
	 * A selected skill lives in the draft of its chat, and the worker's page keeps its chats from test to
	 * test. Dropping them before the page loads makes the chat open on a new one, with nothing attached.
	 * The app reads its chats from disk only when the chat first needs them, so they are read here first.
	 */
	async forgetChats(): Promise<void> {
		await evaluateOnApp(
			this._page,
			async () => {
				const commands = await window.debug.commands();
				await commands.agent.session.restore.do({ activeSessionId: null });
				const { sessions } = await commands.agent.session.list.do({});
				for (const session of sessions) await commands.agent.session.delete.do({ sessionId: session.id });
			},
			undefined,
		);
	}

	/**
	 * The toolbar shows the chat's button only when GES has an AI server, and the stand's GES has none: the
	 * panel opens through its store, as it does in the specs of the ordinary web app. On a self-hosted GES the
	 * button also needs the workspace's edit right, so a reader's chat here stands for one on GES Cloud.
	 */
	async open(): Promise<void> {
		await evaluateOnApp(this._page, () => window.debug.agentChat(true), undefined);
		await expect(this.panel).toBeVisible();
	}

	/** Opens «+» and its Skills submenu; a hover that lands while the menu is still drawing opens nothing. */
	async openSkillsMenu(): Promise<ToolsPickerPom> {
		const picker = new ToolsPickerPom(this._page, "skill");
		const skills = this._page.getByRole("menuitem", { name: "Skills", exact: true });
		await expect(async () => {
			if (!(await skills.isVisible()))
				await this.panel.getByRole("button", { name: "Add file and more" }).click({ timeout: ONE_ATTEMPT });
			await skills.hover({ timeout: ONE_ATTEMPT });
			await expect(picker.manage).toBeVisible({ timeout: ONE_ATTEMPT });
		}).toPass({ timeout: HOVER_REVEAL });
		await picker.assertDrawn();
		return picker;
	}

	/** Attaches a workspace skill and waits for its tag. */
	async attachWorkspaceSkill(id: string, title: string): Promise<void> {
		const picker = await this.openSkillsMenu();
		await picker.choose(id);
		await expect(this.skillTag(title)).toBeVisible();
	}

	/** A link in the agent's answers, by its text. */
	answerLink(text: string): Locator {
		return this.panel.getByRole("link", { name: text, exact: true });
	}

	async send(text: string): Promise<void> {
		await this.input.fill(text);
		await this.input.press("Enter");
	}

	/** The user's messages as the agent stored them, with the skill each one was sent with. */
	async sentMessages(): Promise<UserMessage[]> {
		return evaluateOnApp(
			this._page,
			async () => {
				const commands = await window.debug.commands();
				const { sessions } = await commands.agent.session.list.do({});
				return sessions.flatMap((session) =>
					session.events.flatMap((event) =>
						event.type === "user_message"
							? [
									{
										type: event.type,
										content: event.content,
										useSkill: event.useSkill,
										useSkillWorkspaceId: event.useSkillWorkspaceId,
									},
								]
							: [],
					),
				);
			},
			undefined,
		);
	}
}
