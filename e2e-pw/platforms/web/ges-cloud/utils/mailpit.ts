import { expect } from "@playwright/test";
import { INVITATION_MAIL_DELIVERY, MAIL_DELIVERY } from "@utils/budgets";
import { env } from "@utils/utils";

type MailpitMessageSummary = { ID: string };

const SIGN_IN_CODE = /\b\d{6}\b/;

const mailpitApi = async <T>(path: string): Promise<T> => {
	const res = await fetch(`${env("GES_E2E_MAILPIT_URL")}/api/v1/${path}`);
	if (!res.ok) throw new Error(`Mailpit GET /${path} failed: ${res.status} ${await res.text()}`);
	return (await res.json()) as T;
};

/** Mailpit lists the newest message first. */
const findMessages = async (to: string): Promise<MailpitMessageSummary[]> => {
	const { messages } = await mailpitApi<{ messages: MailpitMessageSummary[] }>(
		`search?query=${encodeURIComponent(`to:"${to.toLowerCase()}"`)}`,
	);
	return messages;
};

export const mailCountFor = async (to: string): Promise<number> => (await findMessages(to)).length;

/**
 * The sign-in code of the newest mail to `to`, once `mailCount` mails have reached it: a resend waits for the second
 * one instead of reading the first.
 */
export const waitForSignInCode = async (to: string, mailCount = 1): Promise<string> => {
	let messages: MailpitMessageSummary[] = [];
	await expect(async () => {
		messages = await findMessages(to);
		expect(messages.length, `mails to ${to} in Mailpit`).toBeGreaterThanOrEqual(mailCount);
	}).toPass({ timeout: MAIL_DELIVERY });

	const { Text } = await mailpitApi<{ Text: string }>(`message/${messages[0].ID}`);
	const code = SIGN_IN_CODE.exec(Text)?.[0];
	if (!code) throw new Error(`no sign-in code in the mail to ${to}:\n${Text}`);
	return code;
};

/** The invitation link as delivered by the server, before any sign-in code is requested. */
export const waitForInviteUrl = async (to: string): Promise<string> => {
	let inviteUrl: string | undefined;
	await expect(async () => {
		const messages = await findMessages(to);
		for (const { ID } of messages) {
			const { Text } = await mailpitApi<{ Text: string }>(`message/${ID}`);
			inviteUrl = Text.match(/https?:\/\/[^\s]+\/enterprise-cloud\/organization\/invites\/accept\?[^\s]+/)?.[0];
			if (inviteUrl) break;
		}
		expect(inviteUrl, `invitation email to ${to}`).toBeTruthy();
	}).toPass({ timeout: INVITATION_MAIL_DELIVERY });
	return inviteUrl!;
};
