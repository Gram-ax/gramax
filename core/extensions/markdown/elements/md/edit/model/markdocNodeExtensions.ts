import EditBlock from "@ext/markdown/elements/md/edit/component/EditBlock";
import EditInline from "@ext/markdown/elements/md/edit/component/EditInline";
import { getMarkdocNodeSchemas, MARKDOC_NODES } from "@ext/markdown/elements/md/model/markdocNodes";
import getExtensionOptions from "@ext/markdown/logic/getExtensionOptions";
import { mergeAttributes, Node } from "@tiptap/core";
import { ReactNodeViewRenderer } from "@tiptap/react";

const markupAttrsInHtml = {
	default: null,
	parseHTML: (element: HTMLElement) => {
		const markup = element.getAttribute("data-markup");
		return markup ? JSON.parse(markup) : null;
	},
	renderHTML: (attributes: { markupAttrs?: object }) =>
		attributes.markupAttrs ? { "data-markup": JSON.stringify(attributes.markupAttrs) } : {},
};

const getMarkdocNodeExtensions = () =>
	Object.entries(getMarkdocNodeSchemas()).map(([name, schema]) => {
		const htmlTag = `markdoc-${name.toLowerCase()}`;
		return Node.create({
			...getExtensionOptions({ schema, name, withAttributes: false }),

			addAttributes() {
				return { ...schema.attrs, markupAttrs: markupAttrsInHtml };
			},

			parseHTML() {
				return [{ tag: htmlTag }];
			},

			renderHTML({ HTMLAttributes }) {
				return [htmlTag, mergeAttributes(HTMLAttributes)];
			},

			addNodeView() {
				return ReactNodeViewRenderer(MARKDOC_NODES[name].block ? EditBlock : EditInline);
			},
		});
	});

export default getMarkdocNodeExtensions;
