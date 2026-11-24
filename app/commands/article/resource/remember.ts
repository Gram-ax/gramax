import { ResponseKind } from "@app/types/ResponseKind";
import { DesktopModeMiddleware } from "@core/Api/middleware/DesktopModeMiddleware";
import type Context from "@core/Context/Context";
import { type CopySource, rememberCopiedFiles } from "@core/Resource/copiedFiles";
import { Command } from "../../../types/Command";

const remember: Command<
	{ ctx: Context; copyId: string; source: CopySource; paths: string[]; openApi: string[] },
	void
> = Command.create({
	path: "article/resource/remember",

	kind: ResponseKind.none,

	middlewares: [new DesktopModeMiddleware()],

	async do({ ctx, ...copied }) {
		await rememberCopiedFiles(this._app, ctx, copied);
	},

	params(ctx, _, body: { copyId: string; source: CopySource; paths: string[]; openApi: string[] }) {
		return { ctx, copyId: body.copyId, source: body.source, paths: body.paths, openApi: body.openApi };
	},
});

export default remember;
