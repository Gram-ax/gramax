import { type RenderableTreeNodes, renderers } from "@ext/markdown/core/render/logic/Markdoc";
import type { ReactNode } from "react";

const TableDBLink = ({ href, children }: { href: string; children: ReactNode }) => (
	<a data-component="link" href={href} rel="noopener" target="_blank">
		{children}
	</a>
);

const renderTableDBHtml = (renderTree: RenderableTreeNodes): string =>
	renderers.html(renderTree, { components: { Link: TableDBLink } });

export default renderTableDBHtml;
