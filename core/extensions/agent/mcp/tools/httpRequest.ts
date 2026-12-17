import { getExecutingEnvironment, isTauriMobile } from "@app/resolveModule/env";
import { isHtmlContentType, readPublicHtml, requestPublicPage } from "../../browser/publicHttp";
import { AgentAttachmentStore } from "../../core/attachmentStore";
import { LinkAdapter } from "../parser/adapters/linkAdapter";
import { fail, ok, type ToolExecutionContext, type ToolExecutionResult } from "../tool";
import { HttpRequest, type HttpRequestResult } from "../utils/httpRequest";

export const HTTP_METHODS = HttpRequest.METHODS;

type HttpRequestInput = {
	url: string;
	method?: string;
	headers?: Record<string, string>;
	body?: string;
	auth?: { username: string; password: string };
};

export async function runHttpRequest({
	app,
	ctx,
	input,
	sessionId,
	signal,
	containsResolvedSecrets,
}: ToolExecutionContext): Promise<ToolExecutionResult> {
	const { url, method: rawMethod, headers, body, auth } = input as HttpRequestInput;

	if (!url?.trim()) {
		return fail("url is required");
	}

	let method: (typeof HTTP_METHODS)[number];
	try {
		HttpRequest.normalizeUrl(url);
		method = HttpRequest.normalizeMethod(rawMethod);
	} catch (e) {
		const msg = e instanceof Error ? e.message : String(e);
		return fail(msg);
	}

	const requestHeaders = auth
		? {
				...headers,
				Authorization: `Basic ${Buffer.from(`${auth.username}:${auth.password}`).toString("base64")}`,
			}
		: headers;
	const requestBody =
		method !== "GET" && body !== undefined ? await LinkAdapter.toExternal(body, app.wm, ctx.domain) : undefined;

	let result: HttpRequestResult;
	let sourceUrl = url;
	try {
		const parsed = new URL(url);
		if (
			getExecutingEnvironment() === "tauri" &&
			!isTauriMobile() &&
			sessionId &&
			method === "GET" &&
			!auth &&
			body === undefined &&
			!Object.keys(headers ?? {}).length &&
			!parsed.username &&
			!parsed.password
		) {
			const page = await requestPublicPage({
				url,
				sessionId,
				signal,
				allowExceptions: !containsResolvedSecrets,
			});
			sourceUrl = page.url;
			result = await HttpRequest.fromResponse(sourceUrl, page.response);
			if (page.exceptionUsed && isHtmlContentType(result.contentType)) {
				result.body = readPublicHtml(result.body, sourceUrl).accessibilityTree;
			}
		} else
			result = await HttpRequest.request({
				url,
				method,
				headers: requestHeaders,
				body: requestBody !== undefined ? { type: "text", data: requestBody } : undefined,
			});
	} catch (e) {
		return fail(
			HttpRequest.describeFailure(e),
			getExecutingEnvironment() === "tauri" ? { url: sourceUrl } : undefined,
		);
	}

	signal?.throwIfAborted();
	return reportHttpResult(result, sourceUrl, app, sessionId);
}

export async function reportHttpResult(
	result: HttpRequestResult,
	url: string,
	app: ToolExecutionContext["app"],
	sessionId?: string,
): Promise<ToolExecutionResult> {
	try {
		if ((result.attachment || !HttpRequest.isTextContentType(result.contentType)) && result.bytes) {
			if (!result.ok) return fail(`HTTP request failed: ${result.status} ${result.statusText} (${url})`);
			if (!sessionId) return fail("Session is required to store a binary HTTP response");
			AgentAttachmentStore.assertAttachmentExtension(result.filename);
			const fileHandles = app.agentManager.sessions.fileHandles(sessionId);
			if (!fileHandles) return fail("Session is required to store a binary HTTP response");
			const [saved] = await app.agentManager.attachments.put(sessionId, [
				{
					name: result.filename,
					mime: result.contentType ?? "application/octet-stream",
					size: result.bytes.byteLength,
					content: result.bytes,
				},
			]);
			if (!saved) return fail("Failed to store binary HTTP response");
			return ok({
				status: result.status,
				statusText: result.statusText,
				ok: result.ok,
				attachmentItemPath: fileHandles.issue({
					kind: "attachment",
					storagePath: saved.storagePath,
					filename: saved.originalFilename,
				}),
				mime: saved.mime,
				size: saved.size,
			});
		}

		return ok({
			status: result.status,
			statusText: result.statusText,
			ok: result.ok,
			body: result.body,
		});
	} catch (e) {
		const msg = e instanceof Error ? e.message : String(e);
		return fail(`Failed to store binary HTTP response: ${msg}`, { url });
	}
}
