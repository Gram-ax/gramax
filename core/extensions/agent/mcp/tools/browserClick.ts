import { getExecutingEnvironment, isTauriMobile } from "@app/resolveModule/env";
import type { AgentBrowserElementSnapshot } from "../../browser/browserHost";
import { fail, ok, type ToolExecutionContext, type ToolExecutionResult } from "../tool";

import { tryPublicNavigation } from "./browserNavigate";

type BrowserClickInput = {
	elementId: string;
};

export async function runBrowserClick({
	app,
	commands,
	input,
	sessionId,
	signal,
}: ToolExecutionContext): Promise<ToolExecutionResult> {
	if (!sessionId) return fail("Browser tools require an active agent session");
	const { elementId } = input as BrowserClickInput;
	if (!elementId?.trim()) return fail("elementId is required");

	try {
		if (getExecutingEnvironment() === "tauri" && !isTauriMobile()) {
			const { element } = (await commands.agent.browser.readElement.do({
				sessionId,
				elementId,
			})) as AgentBrowserElementSnapshot;
			if (element?.href && /^https?:\/\//i.test(element.href)) {
				const result = await tryPublicNavigation({ url: element.href, sessionId, app, signal });
				if (result) return result;
			}
		}
		return ok(await commands.agent.browser.click.do({ sessionId, elementId }));
	} catch (error) {
		return fail(error instanceof Error ? error.message : String(error));
	}
}
