import type ApiRequest from "@core/Api/ApiRequest";
import type ApiResponse from "@core/Api/ApiResponse";
import { apiUtils } from "@core/Api/apiUtils";
import { AllowedOriginsMiddleware } from "@core/Api/middleware/AllowedOriginsMiddleware";
import { HttpMethodsMiddleware } from "@core/Api/middleware/HttpMethodsMiddleware";
import { MainMiddleware } from "@core/Api/middleware/MainMiddleware";
import { TokenValidationMiddleware } from "@core/Api/middleware/TokenValidationMiddleware";
import Path from "@core/FileProvider/Path/Path";
import MimeTypes from "@core-ui/ApiServices/Types/MimeTypes";
import ExceptionsResponse from "@ext/publicApi/ExceptionsResponse";
import { ApplyApiMiddleware } from "../../../../../../../logic/Api/ApplyMiddleware";

export default ApplyApiMiddleware(
	async function (req: ApiRequest, res: ApiResponse) {
		const context = await this.app.contextFactory.fromNode({ req, res });
		const dataProvider = this.app.sitePresenterFactory.fromContext(context);
		const catalogName = req.query.catalogId as string;
		const articleId = req.query.articleId as string;
		const { article, catalog } = await dataProvider.getArticleByPathOfCatalog([catalogName, articleId], []);
		const exceptionsResponse = new ExceptionsResponse(res, context);

		if (exceptionsResponse.checkArticleAvailability(catalog, catalogName, article, articleId)) return;

		const src = req.query.resourcePath as string;

		const resource = await this.commands.article.resource.get.do({
			src: new Path(src),
			ctx: context,
			articlePath: article.ref.path,
			catalogName: catalogName,
			ifNotExistsErrorText: null,
			mimeType: null,
			providerType: null,
		});

		if (!resource || !(await resource.hashItem.getContent())) {
			exceptionsResponse.getResourceException(catalogName, articleId, src);
			return;
		}
		const { mime, hashItem } = resource;

		if (mime) res.setHeader("Content-Type", mime);
		if (mime === MimeTypes.xml || mime === MimeTypes.xls || mime === MimeTypes.xlsx)
			res.setHeader("Content-Disposition", `attachment; filename=${encodeURIComponent(src)}`);

		if (req.method === "HEAD") {
			const content = await hashItem.getContent();
			if (content) {
				res.setHeader("Content-Length", `${Buffer.byteLength(content, "utf8")}`);
			}
			res.end();
			return;
		}

		if (hashItem) await apiUtils.sendWithETag(req, res, hashItem, this.app.hashes);
	},
	[
		new MainMiddleware(),
		new AllowedOriginsMiddleware(),
		new HttpMethodsMiddleware(),
		new TokenValidationMiddleware(),
	],
);
