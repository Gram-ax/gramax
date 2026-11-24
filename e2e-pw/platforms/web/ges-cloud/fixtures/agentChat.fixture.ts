import type { Browser, Page, TestInfo } from "@playwright/test";
import { env } from "@utils/utils";
import type { E2eAiChatRequest } from "../../../../scripts/ges-cloud-ai-models";
import type { GesCloudSeedConfig, GesCloudSeedMember } from "../../../../scripts/ges-cloud-seed-config";
import { GesCloudAgentChatPom } from "../pom/agentChat.pom";
import { restrictMember, seedAiWallet, seedMember } from "../utils/runDatabase";
import { excludeMembers, openSeededAccount } from "../utils/seedAccount";
import { createCatalogOn, gesCloudTest, skipAgentChatAutoOpen, skipFirstVisitPrompts } from "./gesCloud.fixture";

// The welcome grant a new organization starts with.
const PREPARED_AI_WALLET = "100.00";

const fakeAiUrl = () => `http://127.0.0.1:${env.optional("GES_E2E_AI_PORT") ?? 8091}`;

type AgentChatFixture = {
	/** Sets the organization's AI wallet for the test; it starts and ends the test with the prepared balance. */
	setAiWallet: (balance: string) => Promise<void>;
	/** The organization's AI wallet as the Billing tab gets it from GES. */
	aiWalletBalance: () => Promise<number>;
	/** The owner's agent chat, closed, over the article of a new local catalog, with no chats of earlier tests. */
	chat: GesCloudAgentChatPom;
	/** The chat of a member the organization gave no access to the agent, over a catalog of their own. */
	chatWithoutAiAccess: GesCloudAgentChatPom;
	/**
	 * The chat of a member who created a catalog with full access and was then put into the restricted mode of a
	 * suspended subscription: a restricted member can no longer create one.
	 */
	chatOfRestrictedMember: GesCloudAgentChatPom;
	/** The requests the fake ges-ai received during the run, from every worker. */
	aiChatRequests: () => Promise<E2eAiChatRequest[]>;
};

type MemberChatSetup = {
	browser: Browser;
	owner: Page;
	seedAccount: GesCloudSeedConfig;
	testInfo: TestInfo;
	member: Omit<GesCloudSeedMember, "email" | "active">;
};

type MemberChat = { email: string; page: Page; chat: GesCloudAgentChatPom };

/** A disposable active editor of the organization, signed in on a page of their own over a new local catalog. */
const useMemberChat = async (
	{ browser, owner, seedAccount, testInfo, member }: MemberChatSetup,
	use: (memberChat: MemberChat) => Promise<void>,
) => {
	const email = `agent-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@example.com`;
	const { baseURL, locale, ignoreHTTPSErrors } = testInfo.project.use;
	const context = await browser.newContext({ baseURL, locale, ignoreHTTPSErrors });
	try {
		await seedMember(owner, seedAccount, { ...member, email, active: true, editor: true });
		await skipFirstVisitPrompts(context);
		await skipAgentChatAutoOpen(context, email);
		const page = await context.newPage();
		await openSeededAccount(page, seedAccount, email);
		await createCatalogOn(page, `https://${seedAccount.organizationId}.gramax.com`);
		await use({ email, page, chat: new GesCloudAgentChatPom(page) });
	} finally {
		await context.close();
		await excludeMembers(owner, [email]);
	}
};

export const agentChatTest = gesCloudTest.extend<AgentChatFixture>({
	setAiWallet: async ({ seedAccount }, use) => {
		await seedAiWallet(seedAccount, PREPARED_AI_WALLET);
		try {
			await use((balance) => seedAiWallet(seedAccount, balance));
		} finally {
			await seedAiWallet(seedAccount, PREPARED_AI_WALLET);
		}
	},

	aiWalletBalance: async ({ member }, use) => {
		await use(async () => {
			const wallet = await member.page.evaluate(async () => {
				const response = await fetch("/enterprise-cloud/organization/billing/ai-wallet");
				if (!response.ok) throw new Error(`GES answered ${response.status} for the AI wallet`);
				return (await response.json()) as { balance: string };
			});
			return Number(wallet.balance);
		});
	},

	chat: async ({ member, createCatalog, setAiWallet: _setAiWallet }, use) => {
		const chat = new GesCloudAgentChatPom(member.page);
		await chat.forgetChats();
		await createCatalog();
		await use(chat);
	},

	chatWithoutAiAccess: async ({ browser, member, seedAccount, setAiWallet: _setAiWallet }, use, testInfo) => {
		await useMemberChat(
			{ browser, owner: member.page, seedAccount, testInfo, member: { aiAgentAccess: false } },
			({ chat }) => use(chat),
		);
	},

	chatOfRestrictedMember: async ({ browser, member, seedAccount, setAiWallet: _setAiWallet }, use, testInfo) => {
		await useMemberChat(
			{ browser, owner: member.page, seedAccount, testInfo, member: { aiAgentAccess: true } },
			async ({ email, page, chat }) => {
				await restrictMember(seedAccount, email);
				await page.reload();
				await use(chat);
			},
		);
	},

	// biome-ignore lint/correctness/noEmptyPattern: Playwright requires the destructuring form
	aiChatRequests: async ({}, use) => {
		await use(async () => {
			const response = await fetch(`${fakeAiUrl()}/e2e/chat-requests`);
			if (!response.ok) throw new Error(`fake ges-ai answered ${response.status}`);
			return (await response.json()) as E2eAiChatRequest[];
		});
	},
});
