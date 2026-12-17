import { BlockFrame } from "@ext/markdown/core/element/BlockFrame";
import getComponents from "@ext/markdown/core/render/components/getComponents/getComponents";
import Renderer from "@ext/markdown/core/render/components/Renderer";
import type { JSONContent } from "@tiptap/core";

const RenderInline = ({ node }: { node: JSONContent }) => {
	return (
		<BlockFrame asChild>
			<span className="focus-pointer-events inline rounded-sm">
				{Renderer(node, { components: getComponents() })}
			</span>
		</BlockFrame>
	);
};

export default RenderInline;
