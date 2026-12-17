import getComponents from "@ext/markdown/core/render/components/getComponents/getComponents";
import Renderer from "@ext/markdown/core/render/components/Renderer";
import type { JSONContent } from "@tiptap/core";
import { useMemo } from "react";

const HtmlTagComponent = ({ tree }: { tree: JSONContent }) => {
	const content = Renderer(tree, { components: useMemo(getComponents, []) });
	return content;
};

export default HtmlTagComponent;
