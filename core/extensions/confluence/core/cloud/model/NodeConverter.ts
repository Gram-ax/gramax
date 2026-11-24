import type ConfluenceSourceData from "@ext/confluence/core/model/ConfluenceSourceData";
import type { JSONContent } from "@tiptap/core";

type NodeConverter = (
	node: JSONContent,
	ctx: { save; confluencePageUrl: string; data: ConfluenceSourceData; authServiceUrl?: string },
) => JSONContent | Promise<JSONContent>;

export default NodeConverter;
