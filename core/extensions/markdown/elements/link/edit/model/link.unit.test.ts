import Link from "@ext/markdown/elements/link/edit/model/link";
import Paragraph from "@ext/markdown/elements/paragraph/edit/model/paragraph";
import { Editor } from "@tiptap/core";
import Document from "@tiptap/extension-document";
import Text from "@tiptap/extension-text";

describe("editor link rendering", () => {
	test.each(["#target-heading", "#%D1%80%D0%B0%D0%B7%D0%B4%D0%B5%D0%BB"])(
		"keeps %s relative to the current document",
		(href) => {
			const editor = new Editor({
				extensions: [Document, Paragraph, Text, Link],
				content: `<p><a href="${href}">Heading</a></p>`,
			});
			try {
				expect(editor.view.dom.querySelector("a").getAttribute("href")).toBe(href);
			} finally {
				editor.destroy();
			}
		},
	);
});
