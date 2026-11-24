import { ResponseKind } from "@app/types/ResponseKind";
import { Command } from "../../../types/Command";

const setBrowserAllowed: Command<{ sessionId: string; allowed: boolean }, unknown> = Command.create({
	path: "agent/browser/setBrowserAllowed",

	kind: ResponseKind.json,

	async do({ sessionId, allowed }) {
		await this._app.agentManager.sessions.setBrowserAllowed(sessionId, allowed);
		return { browserAllowed: allowed };
	},

	params(_ctx, q, body) {
		const payload = body && typeof body === "object" ? (body as Record<string, unknown>) : q;
		return { sessionId: String(payload.sessionId ?? ""), allowed: !!payload.allowed };
	},
});

export default setBrowserAllowed;
