import resolveModule from "@app/resolveModule/frontend";
import { AgentAttachmentStore } from "../../core/attachmentStore";
import { fail, ok, type ToolExecutionContext, type ToolExecutionResult } from "../tool";
import { Attachment } from "../utils/attachment";

const MAIL_PROTOCOLS = ["imaps:", "smtps:"] as const;
export const MAIL_ATTACHMENT_ENCODINGS = ["base64", "quoted-printable", "7bit", "8bit", "binary"] as const;

type MailRequestInput = {
	url: string;
	command?: string;
	body?: string;
	auth?: { username: string; password: string };
	attachment?: { uid: number; section: string; encoding: string; filename: string; mime?: string };
};

const errorMessage = (error: unknown): string => {
	if (error instanceof Error) return error.message;
	if (typeof error === "object" && error && "message" in error && typeof error.message === "string") {
		return error.message;
	}
	return String(error);
};

export async function runMailRequest(context: ToolExecutionContext): Promise<ToolExecutionResult> {
	const { app, input, sessionId, signal } = context;
	const { url, command, body, auth, attachment } = input as MailRequestInput;
	if (!url?.trim()) return fail("url is required");

	let parsedUrl: URL;
	try {
		parsedUrl = new URL(url);
	} catch {
		return fail(`Invalid url: ${url}`);
	}

	if (!(MAIL_PROTOCOLS as readonly string[]).includes(parsedUrl.protocol)) {
		return fail(`Only imaps and smtps URLs are supported, got: ${parsedUrl.protocol}`);
	}

	try {
		if (attachment !== undefined) {
			if (
				parsedUrl.protocol !== "imaps:" ||
				!parsedUrl.pathname.split("/").some(Boolean) ||
				command !== undefined ||
				body !== undefined
			) {
				return fail("attachment requires an IMAPS mailbox URL without command or body");
			}
			if (!attachment || typeof attachment.filename !== "string" || !attachment.filename.trim()) {
				return fail("attachment filename is required");
			}
			const { uid, section, encoding, mime } = attachment;
			if (
				!Number.isInteger(uid) ||
				uid < 1 ||
				uid > 0xffffffff ||
				typeof section !== "string" ||
				section.length > 128 ||
				!/^[1-9]\d*(\.[1-9]\d*)*$/.test(section) ||
				!(MAIL_ATTACHMENT_ENCODINGS as readonly string[]).includes(encoding)
			) {
				return fail(
					"attachment requires a positive UID, a numeric MIME section and a supported transfer encoding",
				);
			}
			const filename = attachment.filename.replace(/[/\\<>:"|?*\p{Cc}]/gu, "_").trim();
			AgentAttachmentStore.assertAttachmentExtension(filename);
			if (!sessionId || !app.agentManager.sessions.fileHandles(sessionId)) {
				return fail("Session is required to store a mail attachment");
			}

			const {
				attachmentBase64,
				status,
				statusText,
				ok: fetched,
				truncated,
			} = await resolveModule("mailFetch")({
				url: parsedUrl.toString(),
				auth,
				attachment: { uid, section, encoding },
			});
			if (!fetched || truncated || attachmentBase64 === undefined) {
				return fail(
					truncated ? "IMAP response was truncated" : `IMAP attachment fetch failed: ${status} ${statusText}`,
				);
			}
			signal?.throwIfAborted();
			const content = Buffer.from(attachmentBase64, "base64");
			const contentType = typeof mime === "string" && mime ? mime : "application/octet-stream";
			const attachmentItemPath = await Attachment.saveBytes(context, filename, contentType, content);
			return ok({
				attachmentItemPath,
				filename,
				mime: contentType,
				size: content.byteLength,
			});
		}

		const result = await resolveModule("mailFetch")({
			url: parsedUrl.toString(),
			command: command?.trim() || undefined,
			body,
			auth,
		});
		return ok(result);
	} catch (e) {
		return fail(`Mail request failed: ${errorMessage(e)}`);
	}
}
