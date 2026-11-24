import { execFile } from "node:child_process";
import { join } from "node:path";
import { promisify } from "node:util";
import { type BrowserContext, expect, type Page } from "@playwright/test";
import type {
	GesCloudSeedConfig,
	GesCloudSeedMember,
	GesCloudSeedMemberTarget,
	GesCloudSeedSubscription,
} from "../../../../scripts/ges-cloud-seed-config";

const DB_SCRIPT = join(import.meta.dirname, "../../../../scripts/ges-cloud-db.ts");

const runDbCommand = (account: GesCloudSeedConfig, args: string[]) =>
	promisify(execFile)("bun", [DB_SCRIPT, ...args], {
		env: { ...process.env, GES_E2E_ACCOUNT: String(account.account) },
	});

export const seedMember = async (
	page: Page,
	account: GesCloudSeedConfig,
	member: GesCloudSeedMember,
): Promise<void> => {
	// Assign the requested roles through the API: inserting an editor first would count its seat twice in the guard.
	const { stdout } = await runDbCommand(account, [
		"seed-member",
		JSON.stringify({ ...member, editor: false, admin: false }),
	]);
	const target = JSON.parse(stdout) as GesCloudSeedMemberTarget;
	// The existing update endpoint invalidates the server's permission caches after a direct DB insert.
	const status = await page.evaluate(
		async ({ target, role, setAdmin }) => {
			const response = await fetch("/enterprise-cloud/organization/members/update", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ target, role, setAdmin }),
			});
			return response.status;
		},
		{ target, role: member.editor || member.admin ? "editor" : "reader", setAdmin: Boolean(member.admin) },
	);
	expect(status, "refresh permissions of the prepared member").toBe(204);
};

/** Puts the prepared organization's subscription into `state`; the next load of the Billing tab shows it. */
export const seedSubscription = async (account: GesCloudSeedConfig, state: GesCloudSeedSubscription): Promise<void> => {
	await runDbCommand(account, ["seed-subscription", JSON.stringify(state)]);
};

/** Sets the prepared organization's AI wallet; GES reads it on every request of the agent. */
export const seedAiWallet = async (account: GesCloudSeedConfig, balance: string): Promise<void> => {
	await runDbCommand(account, ["seed-ai-wallet", balance]);
};

/** Puts a member into the restricted mode of a suspended subscription; GES reads it on every request of the agent. */
export const restrictMember = async (account: GesCloudSeedConfig, email: string): Promise<void> => {
	await runDbCommand(account, ["restrict-member", email]);
};

export const useSeedSession = async (
	context: BrowserContext,
	account: GesCloudSeedConfig,
	email: string,
): Promise<void> => {
	const { stdout } = await runDbCommand(account, ["session", email]);
	await context.addCookies([JSON.parse(stdout)]);
};

/**
 * Moves every sign-in code of the email `seconds` into the past in the run's database, as if that much time had
 * passed for GES: a code expires, a send limit lets go. Only the server's clock moves — a countdown already on the
 * screen keeps its own.
 */
export const shiftEmailCodes = async (email: string, seconds: number): Promise<void> => {
	// The specs run on Node; the script talks to Postgres through Bun's client.
	await promisify(execFile)("bun", [DB_SCRIPT, "shift-email-codes", email.toLowerCase(), String(seconds)]);
};
