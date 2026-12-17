import { getExecutingEnvironment, isTauriMobile } from "@app/resolveModule/env";
import { isHtmlContentType, readPublicHtml, requestPublicPage } from "../../browser/publicHttp";
import { fail, ok, type ToolExecutionContext, type ToolExecutionResult } from "../tool";
import { HttpRequest } from "../utils/httpRequest";
import { reportHttpResult } from "./httpRequest";

type BrowserNavigateInput = {
	url: string;
};

export async function runBrowserNavigate({
	app,
	commands,
	input,
	sessionId,
	signal,
}: ToolExecutionContext): Promise<ToolExecutionResult> {
	if (!sessionId) return fail("Browser tools require an active agent session");
	const { url } = input as BrowserNavigateInput;
	if (!url?.trim()) return fail("url is required");

	try {
		const result = await tryPublicNavigation({ url, sessionId, app, signal });
		if (result) return result;
		return ok(await commands.agent.browser.navigate.do({ sessionId, url }));
	} catch (error) {
		return fail(error instanceof Error ? error.message : String(error));
	}
}

export async function tryPublicNavigation({
	url,
	sessionId,
	app,
	signal,
}: {
	url: string;
	sessionId: string;
	app: ToolExecutionContext["app"];
	signal?: AbortSignal;
}): Promise<ToolExecutionResult | null> {
	if (getExecutingEnvironment() !== "tauri" || isTauriMobile()) return null;
	const page = await requestPublicPage({ url, sessionId, signal, probe: true });
	if (!page.exceptionUsed) {
		if (!page.download || !page.response.ok) return null;
		const result = await HttpRequest.fromResponse(page.url, page.response);
		signal?.throwIfAborted();
		if (result.attachment || !HttpRequest.isTextContentType(result.contentType)) {
			return await reportHttpResult(result, page.url, app, sessionId);
		}
		return null;
	}

	const result = await HttpRequest.fromResponse(page.url, page.response);
	signal?.throwIfAborted();
	if (result.attachment || !HttpRequest.isTextContentType(result.contentType)) {
		return await reportHttpResult(result, page.url, app, sessionId);
	}
	const snapshot = isHtmlContentType(result.contentType)
		? readPublicHtml(result.body, page.url)
		: { url: page.url, accessibilityTree: result.body, isBottomReached: true };
	return ok({
		...snapshot,
		note: "This is a static public page. Follow an HTTP(S) link by calling browser_navigate with its URL.",
	});
}
