import { getExecutingEnvironment } from "@app/resolveModule/env";
import { ResponseKind } from "@app/types/ResponseKind";
import EnterpriseApi from "@ext/enterprise/EnterpriseApi";
import { Command } from "../../types/Command";

const gesVersion: Command<Record<string, never>, string | null> = Command.create({
	path: "enterprise/gesVersion",

	kind: ResponseKind.json,

	async do() {
		const isTauri = getExecutingEnvironment() === "tauri";
		if (!isTauri) return null;

		const gesUrl = this._app.em.getConfig().gesUrl;
		if (!gesUrl) return null;

		return (await new EnterpriseApi(gesUrl).getVersion()) ?? null;
	},

	params() {
		return {};
	},
});

export default gesVersion;
