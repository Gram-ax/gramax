import renderHtml from "@ext/markdown/core/render/logic/renderHtml";
import type { JSONContent } from "@tiptap/core";
import type { ReactNode } from "react";

const TableDBLink = ({ href, children }: { href: string; children: ReactNode }) => (
	<a data-component="link" href={href} rel="noopener" target="_blank">
		{children}
	</a>
);

const renderTableDBHtml = (tree: JSONContent): string =>
	renderHtml(tree, {
		components: {
			doc: "article",
			paragraph: "p",
			hard_break: "br",
			link: TableDBLink,
			file: TableDBLink,
		},
	});

export default renderTableDBHtml;
