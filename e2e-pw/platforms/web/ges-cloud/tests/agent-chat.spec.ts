import { expect } from "@playwright/test";
import { AGENT_LLM_RETRIES } from "@utils/budgets";
import {
	E2E_AI_MODELS,
	E2E_AI_PARTIAL_ANSWER,
	E2E_AI_SCENARIOS,
	type E2eAiChatRequest,
	e2eAiAnswer,
} from "../../../../scripts/ges-cloud-ai-models";
import { agentChatTest as test } from "../fixtures/agentChat.fixture";

const AGENT_NOT_RESPONDING = "The AI agent isn’t responding";

const { a: MODEL_A, b: MODEL_B, reasoning: REASONING_MODEL } = E2E_AI_MODELS;

const uniqueMessage = () => `E2E question ${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

/** The steps of a conversation that carried the message, leaving out the request for the chat's title. */
const stepsWith = (requests: E2eAiChatRequest[], message: string) =>
	requests.filter((request) => request.withTools && request.user.includes(message));

test.describe("GES Cloud AI agent chat", () => {
	test("answers a message with the first model of the list", async ({ chat, aiChatRequests }) => {
		const message = uniqueMessage();

		await chat.open();
		await expect(chat.modelMenu(MODEL_A.title)).toBeVisible();
		await chat.send(message);

		await expect(chat.panel.getByText(e2eAiAnswer(MODEL_A))).toBeVisible();
		expect(stepsWith(await aiChatRequests(), message).map((request) => request.model)).toEqual([MODEL_A.id]);
	});

	test("sends the next message to the model picked in the menu", async ({ chat, aiChatRequests }) => {
		const message = uniqueMessage();

		await chat.open();
		await chat.chooseModel(MODEL_A.title, MODEL_B.title);
		await chat.send(message);

		await expect(chat.panel.getByText(e2eAiAnswer(MODEL_B))).toBeVisible();
		expect(stepsWith(await aiChatRequests(), message).map((request) => request.model)).toEqual([MODEL_B.id]);
	});

	test("sends the reasoning effort picked in the model's menu", async ({ chat, aiChatRequests }) => {
		const message = uniqueMessage();

		await chat.open();
		await chat.chooseModel(MODEL_A.title, REASONING_MODEL.title);
		await chat.chooseHighestReasoning(REASONING_MODEL.title, "High");
		await chat.send(message);

		await expect(chat.panel.getByText(e2eAiAnswer(REASONING_MODEL))).toBeVisible();
		const steps = stepsWith(await aiChatRequests(), message);
		expect(steps.map(({ model, reasoningEffort }) => ({ model, reasoningEffort }))).toEqual([
			{ model: REASONING_MODEL.id, reasoningEffort: "high" },
		]);
	});

	test("keeps the model of a chat after a reload", async ({ chat, member }) => {
		await chat.open();
		await chat.chooseModel(MODEL_A.title, MODEL_B.title);
		await chat.send(uniqueMessage());
		await expect(chat.panel.getByText(e2eAiAnswer(MODEL_B))).toBeVisible();

		await member.page.reload();
		await chat.open();

		await expect(chat.panel.getByText(e2eAiAnswer(MODEL_B))).toBeVisible();
		await expect(chat.modelMenu(MODEL_B.title)).toBeVisible();
	});

	test("starts a new chat on the model picked last and keeps a model per chat", async ({ chat }) => {
		const first = uniqueMessage();
		const second = uniqueMessage();
		await chat.open();
		await chat.chooseModel(MODEL_A.title, MODEL_B.title);
		await chat.send(first);
		await expect(chat.panel.getByText(e2eAiAnswer(MODEL_B))).toBeVisible();

		await chat.startNewChat();
		await expect(chat.modelMenu(MODEL_B.title)).toBeVisible();
		await chat.chooseModel(MODEL_B.title, MODEL_A.title);
		await chat.send(second);
		await expect(chat.panel.getByText(e2eAiAnswer(MODEL_A))).toBeVisible();

		await chat.openChat(first);
		await expect(chat.modelMenu(MODEL_B.title)).toBeVisible();
		await chat.openChat(second);
		await expect(chat.modelMenu(MODEL_A.title)).toBeVisible();
	});

	test("charges the organization's AI wallet for an answer", async ({ chat, aiWalletBalance }) => {
		const before = await aiWalletBalance();

		await chat.open();
		await chat.send(uniqueMessage());
		await expect(chat.panel.getByText(e2eAiAnswer(MODEL_A))).toBeVisible();

		await expect.poll(aiWalletBalance, { message: "the answer is charged" }).toBeLessThan(before);
	});

	test("shows the AI server's failure, charges nothing and answers the message sent again", async ({
		chat,
		aiWalletBalance,
	}) => {
		const before = await aiWalletBalance();

		await chat.open();
		await chat.send(`${uniqueMessage()} ${E2E_AI_SCENARIOS.http500}`);

		await expect(chat.panel.getByText(AGENT_NOT_RESPONDING)).toBeVisible({
			timeout: AGENT_LLM_RETRIES,
		});
		expect(await aiWalletBalance(), "a failed request is not charged").toBe(before);

		await chat.send(`${uniqueMessage()} ${E2E_AI_SCENARIOS.answer}`);
		await expect(chat.panel.getByText(e2eAiAnswer(MODEL_A))).toBeVisible();
		await expect.poll(aiWalletBalance, { message: "the answer is charged" }).toBeLessThan(before);
	});

	test("shows a broken answer stream, charges nothing and answers the message sent again", async ({
		chat,
		aiWalletBalance,
	}) => {
		const before = await aiWalletBalance();

		await chat.open();
		await chat.send(`${uniqueMessage()} ${E2E_AI_SCENARIOS.brokenStream}`);

		await expect(chat.panel.getByText(E2E_AI_PARTIAL_ANSWER)).toBeVisible();
		await expect(chat.panel.getByText(AGENT_NOT_RESPONDING)).toBeVisible();
		expect(await aiWalletBalance(), "a broken answer is not charged").toBe(before);

		await chat.send(`${uniqueMessage()} ${E2E_AI_SCENARIOS.answer}`);
		await expect(chat.panel.getByText(e2eAiAnswer(MODEL_A))).toBeVisible();
		await expect.poll(aiWalletBalance, { message: "the answer is charged" }).toBeLessThan(before);
	});

	test("stops waiting for an AI server that does not answer and charges nothing", async ({
		chat,
		aiChatRequests,
		aiWalletBalance,
	}) => {
		const message = uniqueMessage();
		const before = await aiWalletBalance();

		await chat.open();
		await chat.send(`${message} ${E2E_AI_SCENARIOS.noAnswer}`);
		await expect
			.poll(async () => stepsWith(await aiChatRequests(), message).length, {
				message: "the step reaches the AI server",
			})
			.toBe(1);
		await chat.stopButton.click();

		await expect(chat.sendButton).toBeVisible();
		await expect(chat.input).toBeEnabled();
		await expect
			.poll(async () => stepsWith(await aiChatRequests(), message).map((request) => request.aborted), {
				message: "GES drops the request to the AI server",
			})
			.toEqual([true]);
		expect(await aiWalletBalance(), "a stopped request is not charged").toBe(before);
	});

	test("refuses the agent to a member without access to it", async ({
		chatWithoutAiAccess: chat,
		aiChatRequests,
	}) => {
		const message = uniqueMessage();

		await chat.open();

		await expect(chat.unavailable("AI agent is unavailable")).toBeVisible();
		await expect(chat.input).toBeDisabled();
		expect(await chat.postToModel(MODEL_A.id, message), "GES answers 403 to the member").toBe(403);
		expect((await aiChatRequests()).filter((request) => request.user.includes(message))).toEqual([]);
	});

	test("refuses the agent to a member in restricted mode", async ({
		chatOfRestrictedMember: chat,
		aiChatRequests,
	}) => {
		const message = uniqueMessage();

		await chat.open();

		await expect(chat.unavailable("AI agent is unavailable")).toBeVisible();
		await expect(chat.input).toBeDisabled();
		expect(await chat.postToModel(MODEL_A.id, message), "GES answers 403 to the member").toBe(403);
		expect((await aiChatRequests()).filter((request) => request.user.includes(message))).toEqual([]);
	});

	test("refuses the agent while the organization's AI balance is negative", async ({
		chat,
		setAiWallet,
		aiChatRequests,
	}) => {
		const message = uniqueMessage();
		await setAiWallet("-10.00");

		await chat.open();

		await expect(chat.unavailable("Your organization’s AI balance is depleted.")).toBeVisible();
		await expect(chat.input).toBeDisabled();
		expect(await chat.postToModel(MODEL_A.id, message), "GES answers 402 to the organization").toBe(402);
		expect((await aiChatRequests()).filter((request) => request.user.includes(message))).toEqual([]);
	});
});
