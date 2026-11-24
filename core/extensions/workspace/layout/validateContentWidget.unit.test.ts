// biome-ignore-all lint/style/useNamingConvention: security payloads use React HTML attribute names
/** @jest-environment node */
import type { ContentWidgetLayoutItem } from "../WorkspaceConfig";
import { validateWidget } from "./validateWidget";

const file = `resources/${"a".repeat(64)}/picture.png`;
const card: ContentWidgetLayoutItem = {
	type: "widget",
	widget: "content",
	id: "12345678-1234-1234-1234-123456789abc",
	w: 2,
	h: 4,
	props: {
		document: { type: "doc", content: [{ type: "image", attrs: { src: file } }] },
	},
};

test("accepts embedded content without treating its resources as workspace pictures", () => {
	expect(validateWidget(card)).toBeNull();
});

test.each([
	{
		type: "blockHtmlTagComponent",
		attrs: {
			content: { type: "div", attrs: { dangerouslySetInnerHTML: { __html: "<img src=x onerror=alert(1)>" } } },
		},
	},
	{ type: "inlineHtmlTagComponent", attrs: { content: { type: "a", attrs: { href: "javascript:alert(1)" } } } },
	{ type: "video", attrs: { path: "javascript:alert(1)//embed" } },
	{ type: "image", attrs: { src: "data:text/html,x" } },
	{ type: "inlineImage", attrs: { src: "//example.com/x" } },
	{ type: "script" },
	{ type: "blockquote" },
	{ type: "codeBlock" },
	{ type: "horizontalRule" },
	{ type: "contentImage", attrs: { file: "../private.png" } },
	{
		type: "paragraph",
		content: [{ type: "text", text: "Click", marks: [{ type: "link", attrs: { href: "javascript:alert(1)" } }] }],
	},
])("rejects unsupported or unsafe content: %j", (node) => {
	expect(validateWidget({ ...card, props: { document: { type: "doc", content: [node] } } })).toBe("document");
});

test.each(["resources/hash/My video.mp4", "./12345678-1234-1234-1234-123456789abc/?????? ??????.png"])(
	"accepts spaces in media paths: %s",
	(path) => {
		for (const type of ["video", "image", "inlineImage"])
			expect(
				validateWidget({
					...card,
					props: {
						document: {
							type: "doc",
							content: [{ type, attrs: type === "video" ? { path } : { src: path } }],
						},
					},
				}),
			).toBeNull();
	},
);
test.each([
	"resources/a\u0000.png",
	"resources/a\u007f.png",
	"resources/a\\b.png",
	"//evil.test/x",
	"javascript:alert(1)",
])("rejects unsafe media paths: %s", (src) => {
	expect(
		validateWidget({ ...card, props: { document: { type: "doc", content: [{ type: "image", attrs: { src } }] } } }),
	).toBe("document");
});
