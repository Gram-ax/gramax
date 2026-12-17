import ConfluenceServerAPI from "@ext/confluence/core/api/ConfluenceServerAPI";
import convertHTMLUnsupportedNode from "@ext/confluence/core/server/logic/convertHTMLUnsupportedNode";
import type ConfluenceServerSourceData from "@ext/confluence/core/server/model/ConfluenceServerSourceData.schema";
import type HTMLNodeConverter from "@ext/confluence/core/server/model/HTMLNodeConverter";
import { logWarn } from "@ext/loggers/opentelemetry";

const image: HTMLNodeConverter = async (imageNode, ctx) => {
	const title = imageNode?.getAttribute("ac:title");
	const pageTitle = imageNode.querySelector("ri\\:page")?.getAttribute("ri:content-title");
	const fileName = imageNode?.querySelector("ri\\:attachment")?.getAttribute("ri:filename");
	if (!fileName) {
		logWarn("confluence-image-not-found");
		return convertHTMLUnsupportedNode(imageNode, ctx.confluencePageUrl);
	}
	const pageData = pageTitle
		? await new ConfluenceServerAPI(ctx.data as ConfluenceServerSourceData).getPageData(pageTitle)
		: null;

	const resourceName = await ctx.save(fileName, pageData?.id);
	if (!resourceName) return convertHTMLUnsupportedNode(imageNode, ctx.confluencePageUrl);
	return {
		type: "image",
		attrs: {
			src: resourceName.newName,
			title: title,
		},
		objects: [],
	};
};

export default image;
