import getComponents from "@ext/markdown/core/render/components/getComponents/getComponents";
import Renderer from "@ext/markdown/core/render/components/Renderer";
import type { JSONContent } from "@tiptap/core";

const RenderBlock = ({ node }: { node: JSONContent }) => {
	return (
		<div className="overflow-x-auto overflow-y-hidden">
			<div className="focus-pointer-events">{Renderer(node, { components: getComponents() })}</div>
		</div>
	);
};

export default RenderBlock;
