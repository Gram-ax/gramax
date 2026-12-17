import { ScaleExtension } from "@ext/article/extensions/scale/models/Scale";
import getExtensions from "@ext/markdown/core/edit/logic/getExtensions";
import Comment from "@ext/markdown/elements/comment/edit/model/comment";
import { getHref } from "@ext/markdown/elements/link/edit/logic/getHref";
import type LinkComponent from "@ext/markdown/elements/link/edit/model/link";
import { mergeAttributes } from "@tiptap/core";
import Document from "@tiptap/extension-document";
import { TrailingNode } from "@tiptap/extensions";

// The article's `/${href}` makes a root-relative link protocol-relative.
const withCorrectHref = (extension: ReturnType<typeof getExtensions>[number]) =>
	extension.name === "link"
		? (extension as typeof LinkComponent).extend({
				renderHTML({ HTMLAttributes }) {
					return [
						"a",
						mergeAttributes(this.options.HTMLAttributes, HTMLAttributes, {
							href: getHref({ attrs: HTMLAttributes }),
						}),
						0,
					];
				},
			})
		: extension;

// The article's complete extension registry; only its document shell and links differ.
const contentExtensions = [
	...getExtensions({ includeResources: true }).map(withCorrectHref),
	ScaleExtension,
	Comment,
	Document,
];

// Keep resource nodes in the schema so existing widgets still open with uploads disabled.
const resourceUploadExtensions = new Set(["fileHandler", "copyMsO"]);
export const getContentExtensions = (allowResources: boolean) =>
	allowResources ? contentExtensions : contentExtensions.filter(({ name }) => !resourceUploadExtensions.has(name));

// A picture or a video that ends the block leaves nowhere to put the cursor after it.
export const trailingParagraph = TrailingNode.configure({ node: "paragraph", notAfter: ["paragraph"] });
