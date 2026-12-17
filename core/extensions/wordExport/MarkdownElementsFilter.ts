import DiagramType from "@core/components/Diagram/DiagramType";
import t from "@ext/localization/locale/translate";
import { isTextNode, readChildren } from "@ext/markdown/core/render/logic/readContent";
import isMermaidExportedAsSource from "@ext/markdown/elements/diagrams/diagrams/mermaid/isMermaidExportedAsSource";
import { Display } from "@ext/properties/models/display";
import type { JSONContent } from "@tiptap/core";

class MarkdownElementsFilter {
	private _errors: Map<string, number>;

	constructor(private _exportedKeys: Set<string>) {
		this._errors = new Map<string, number>();
	}

	private _getChildren(node: JSONContent) {
		return readChildren(node);
	}

	private _findUnsupportedElements(view: JSONContent): void {
		this._getChildren(view)?.forEach((child) => {
			if (!child || isTextNode(child)) return;

			const name = child.type;
			const attrs = child.attrs;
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

			const children = this._getChildren(child);
			if (this._exportedKeys?.has(name)) {
				if (children?.length) this._findUnsupportedElements(child);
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

	public getUnsupportedElements(view: JSONContent) {
		this._errors = new Map<string, number>();
		this._findUnsupportedElements(view);
		return this._errors;
	}

	public getSupportedTree(node: JSONContent) {
		return node;
	}
}

export default MarkdownElementsFilter;
