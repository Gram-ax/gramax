import getFormatterType from "@ext/markdown/core/edit/logic/Formatter/Formatters/typeFormats/getFormatterType";
import markdocNodeMarkdown from "@ext/markdown/elements/md/logic/markdocNodeMarkdown";
import { isMarkdocNode } from "@ext/markdown/elements/md/model/markdocNodes";
import type { Node } from "prosemirror-model";

const markdocNodeLeafText = (leafNode: Node): string => {
	if (!isMarkdocNode(leafNode.type.name)) return null;
	return markdocNodeMarkdown(leafNode.type.name, leafNode.attrs.markupAttrs ?? {}, getFormatterType(null));
};

export default markdocNodeLeafText;
