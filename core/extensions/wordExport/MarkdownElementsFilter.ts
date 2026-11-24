import DiagramType from "@core/components/Diagram/DiagramType";
import t from "@ext/localization/locale/translate";
import type { RenderableTreeNode, Tag } from "@ext/markdown/core/render/logic/Markdoc";
import isMermaidExportedAsSource from "@ext/markdown/elements/diagrams/diagrams/mermaid/isMermaidExportedAsSource";
import { Display } from "@ext/properties/models/display";
import type { JSONContent } from "@tiptap/core";

const MD_COMPONENT_TYPES = new Set(["inlineMd_component", "blockMd"]);

class MarkdownElementsFilter {
	private _errors: Map<string, number>;

	constructor(private _exportedKeys: Set<string>) {
		this._errors = new Map<string, number>();
	}

	private _isPlainText(tag: Tag | JSONContent): boolean {
		return typeof tag === "string";
	}

	private _getChildren(node: Tag | JSONContent) {
		if ("children" in node) return node.children;
		return MD_COMPONENT_TYPES.has(node.type) ? [node.attrs.tag].flat() : node.content;
	}

	private _findUnsupportedElements(renderTree: Tag | JSONContent): void {
		this._getChildren(renderTree).forEach((child) => {
			const tag = child;
			if (!tag || this._isPlainText(tag)) return;

			const name = (("name" in tag && tag.name) || ("type" in tag && tag.type)) as string;
			const attrs = "attributes" in tag ? tag.attributes : tag.attrs;
			if (name === "view" && this._exportedKeys?.has(name)) {
				if (attrs.display === Display.Kanban) {
					this._incrementErrorCount(t("pdf.kanban-view-export-error"));
				}
				return;
			}

			if (name === "diagrams" && attrs.diagramName === DiagramType.mermaid && isMermaidExportedAsSource()) {
				this._incrementErrorCount(t("diagram.error.mermaid-export-next-error"));
				return;
			}

			const children = this._getChildren(tag);
			if (this._exportedKeys?.has(name)) {
				if (children?.length) this._findUnsupportedElements(tag);
			} else {
				this._incrementErrorCount(name);
			}
		});
	}

	private _incrementErrorCount(errorKey: string): void {
		if (this._errors.has(errorKey)) {
			this._errors.set(errorKey, this._errors.get(errorKey) + 1);
		} else {
			this._errors.set(errorKey, 1);
		}
	}

	public getUnsupportedElements(renderTree: Tag) {
		this._errors = new Map<string, number>();
		this._findUnsupportedElements(renderTree);
		return this._errors;
	}

	public getSupportedTree(node: RenderableTreeNode | JSONContent) {
		return node;
	}
}

export default MarkdownElementsFilter;
