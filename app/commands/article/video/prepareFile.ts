import { Command } from "@app/types/Command";
import { ResponseKind } from "@app/types/ResponseKind";
import type Context from "@core/Context/Context";
import type { ResourceRequest } from "@ext/articleProvider/logic/findResourceArticle";
import { addEvent, Level } from "@ext/loggers/opentelemetry";
import findVideoResource from "@ext/media/logic/findVideoResource";
import readVideoFileState from "@ext/media/logic/readVideoFileState";
import type { Preparation } from "@ext/media/stream/objects";
import { readResourceRequest, servesReadableArticleResource } from "../resource/readableArticleResource";
import { portalPull } from "./portalVideo";

type FilePreparation = Preparation | { state: "error"; code: "refused" };

// Not `upstream`: the player would read the file whole then, and a portal serves no video so.
const REFUSED: FilePreparation = { state: "error", code: "refused" };

/** Has the portal's git pull an LFS video its media module cannot stream, and tells how far the pull is. */
const prepareFile: Command<{ ctx: Context; catalogName: string } & ResourceRequest, FilePreparation> = Command.create({
	path: "article/video/prepareFile",

	kind: ResponseKind.json,

	catalogReadAlternative: servesReadableArticleResource(readResourceRequest),

	async do({ ctx, catalogName, ...request }) {
		const { portalVideoFiles } = this._app;
		if (!portalVideoFiles) return REFUSED;
		const resource = await findVideoResource(this._app, ctx, catalogName, request);
		if ("refused" in resource) return REFUSED;

		const fp = this._app.wm.current().getFileProvider();
		const file = await readVideoFileState(fp, resource.absolutePath);
		if (file.kind !== "pointer") return REFUSED;
		const pointer = { oid: file.oid, size: file.size };
		const video = { ctx, catalogName, request, resource, pointer };
		// Pulled only what `getUrl` found the module cannot stream: anyone may ask, and a pull fills the portal's disk.
		if (!portalVideoFiles.isPullAllowed(pointer.oid)) {
			addEvent("pull-not-allowed", Level.Internal, { oid: pointer.oid });
			return REFUSED;
		}

		const preparation = await portalVideoFiles.prepare(portalPull(this._app, video, pointer));
		return preparation.state === "error" && preparation.code === "upstream" ? REFUSED : preparation;
	},

	params(ctx, q) {
		return { ctx, catalogName: q.catalogName, ...readResourceRequest(q) };
	},
});

export default prepareFile;
