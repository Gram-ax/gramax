import { ResponseKind } from "@app/types/ResponseKind";
import { Command } from "../../../types/Command";

const secretsDelete: Command<{ keys: string[] }, { ok: true }> = Command.create({
	path: "agent/secrets/delete",

	kind: ResponseKind.json,

	async do({ keys }) {
		await this._app.agentManager.secrets.deleteMany(keys);
		return { ok: true as const };
	},

	params(_ctx, _q, body) {
		const payload = body && typeof body === "object" ? (body as Record<string, unknown>) : null;
		const keys = Array.isArray(payload?.keys)
			? payload.keys.map((k) => String(k ?? "").trim()).filter((k) => k.length > 0)
			: [];
		return { keys };
	},
});

export default secretsDelete;
