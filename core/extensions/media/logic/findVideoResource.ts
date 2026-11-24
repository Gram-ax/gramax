import type Application from "@app/types/Application";
import type Context from "@core/Context/Context";
import type Path from "@core/FileProvider/Path/Path";
import type { ReadonlyCatalog } from "@core/FileStructue/Catalog/ReadonlyCatalog";
import findResourceArticle, { type ResourceRequest } from "@ext/articleProvider/logic/findResourceArticle";
import { addEvent, Level } from "@ext/loggers/opentelemetry";
import { isVideoPath } from "@ext/markdown/elements/video/logic/videoFormats";

export type VideoResource = { owner: ReadonlyCatalog; absolutePath: Path };

export type VideoResourceRefusal = { refused: "denied" | "unavailable" };

const findVideoResource = async (
	app: Pick<Application, "wm" | "parser" | "parserContextFactory">,
	ctx: Context,
	catalogName: string,
	request: ResourceRequest,
): Promise<VideoResource | VideoResourceRefusal> => {
	// Any other file of the article would be served with the type its name gives, as a page or a script.
	if (!isVideoPath(request.src)) return { refused: "denied" };
	const catalog = await app.wm.current().getCatalog(catalogName, ctx);
	if (!catalog) {
		addEvent("no-catalog", Level.Internal, { catalogName });
		return { refused: "unavailable" };
	}
	const found = await findResourceArticle(app, ctx, catalog, request);
	if ("refused" in found) {
		addEvent(found.refused, Level.Internal, found.attrs);
		return { refused: found.refused === "no-article" ? "unavailable" : "denied" };
	}

	const { article, owner, absolutePath, insideOwner, readableCatalog } = found;
	if (!absolutePath) return { refused: "unavailable" };
	if (insideOwner) return { owner, absolutePath };

	const holder = readableCatalog && (await app.wm.current().getCatalog(readableCatalog.name, ctx));
	if (!holder) {
		addEvent("resource-outside-catalogs", Level.Internal, {
			src: request.src.value,
			article: article.ref.path.value,
		});
		return { refused: "denied" };
	}
	return { owner: holder, absolutePath };
};

export default findVideoResource;
