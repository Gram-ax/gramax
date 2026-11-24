import { ResponseKind } from "@app/types/ResponseKind";
import { AuthorizeMiddleware } from "@core/Api/middleware/AuthorizeMiddleware";
import { DesktopModeMiddleware } from "@core/Api/middleware/DesktopModeMiddleware";
import type Context from "@core/Context/Context";
import DefaultGramaxAi from "@ext/ai/logic/GramaxAi";
import DefaultError from "@ext/errorHandlers/logic/DefaultError";
import { Command } from "../../../types/Command";

const serverAvailable: Command<{ ctx: Context; apiUrl: string }, boolean> = Command.create({
	path: "ai/server/checkServer",

	kind: ResponseKind.json,

	middlewares: [new AuthorizeMiddleware(), new DesktopModeMiddleware()],

	async do({ apiUrl }) {
		try {
			const provider = new DefaultGramaxAi({ apiUrl, token: "" });

			const res = await provider.checkServer();

			if (res.ok === false && res.error) {
				throw new DefaultError(res.error as string);
			}

			return res.ok;
		} catch {
			return false;
		}
	},

	params(ctx, q) {
		const apiUrl = q.apiUrl;

		return { ctx, apiUrl };
	},
});

export default serverAvailable;
