/** @jest-environment node */
// biome-ignore-all lint/style/useNamingConvention: Deliberately malformed HTML payload retains the real React property name.
import { validateContentWidget as clientValidate } from "@ext/workspace/layout/validateContentWidget";
import {
	contentWidgetIds as clientContentIds,
	validWidgetDocument as clientDocument,
	validWidgetDocuments as clientDocuments,
	widgetDocumentsHashInput as clientHash,
} from "@ext/workspace/layout/widgetDocuments";
import { isWidgetId as clientId, isWidgetResourceName as clientName } from "@ext/workspace/layout/widgetFiles";
import { validateContentWidget as serverValidate } from "../../../../services/core/Logic/EnterpriseConfig/Widgets/validateContentWidget";
import {
	contentWidgetIds as serverContentIds,
	validWidgetDocument as serverDocument,
	validWidgetDocuments as serverDocuments,
	widgetDocumentsHashInput as serverHash,
} from "../../../../services/core/Logic/EnterpriseConfig/Widgets/widgetDocuments";
import {
	isWidgetId as serverId,
	isWidgetResourceName as serverName,
} from "../../../../services/core/Logic/EnterpriseConfig/Widgets/widgetFiles";

const id = "12345678-1234-1234-1234-123456789abc";
const base = {
	type: "widget" as const,
	widget: "content" as const,
	id,
	w: 2,
	h: 4,
	props: { document: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Text" }] }] } },
};
const withDocument = (document: unknown) => ({ ...base, props: { document } }) as Parameters<typeof clientValidate>[0];
const media = (type: string, path: string) =>
	withDocument({ type: "doc", content: [{ type, attrs: type === "video" ? { path } : { src: path } }] });
const cases: [string, Parameters<typeof clientValidate>[0], string | null][] = [
	["text", base, null],
	["metadata without a document", withDocument(undefined), null],
	["invalid id", { ...base, id: "invalid" }, "id"],
	["minimum size", { ...base, w: 1, h: 1 }, null],
	["maximum size", { ...base, w: 4, h: 12 }, null],
	["too wide", { ...base, w: 5 }, "size"],
	["odd height", { ...base, h: 3 }, "size"],
	["title limit", { ...base, props: { ...base.props, title: "x".repeat(200) } }, null],
	["long title", { ...base, props: { ...base.props, title: "x".repeat(201) } }, "title"],
	["unknown node", withDocument({ type: "doc", content: [{ type: "future" }] }), "document"],
	["empty text", withDocument({ type: "doc", content: [{ type: "text", text: "" }] }), "document"],
	["heading", withDocument({ type: "doc", content: [{ type: "heading", attrs: { level: 2 } }] }), null],
	["invalid heading", withDocument({ type: "doc", content: [{ type: "heading", attrs: { level: 7 } }] }), "document"],
	[
		"raw HTML component",
		withDocument({
			type: "doc",
			content: [
				{
					type: "blockHtmlTagComponent",
					attrs: {
						content: { type: "div", attrs: { dangerouslySetInnerHTML: { __html: "<script>x</script>" } } },
					},
				},
			],
		}),
		"document",
	],
	[
		"raw HTML component inside an include",
		withDocument({
			type: "doc",
			content: [
				{
					type: "include",
					attrs: { content: [{ type: "blockHtmlTagComponent", attrs: { content: { type: "div" } } }] },
				},
			],
		}),
		"document",
	],
	["html block", withDocument({ type: "doc", content: [{ type: "html", attrs: { content: "<b>x</b>" } }] }), null],
	[
		"unsafe link",
		withDocument({
			type: "doc",
			content: [
				{ type: "text", text: "link", marks: [{ type: "link", attrs: { href: "javascript:alert(1)" } }] },
			],
		}),
		"document",
	],
];
for (const type of ["video", "image", "inlineImage"]) {
	for (const path of [
		"https://example.org/a.png",
		"resources/hash/My video.mp4",
		`./${id}/\u0441\u043d\u0438\u043c\u043e\u043a \u044d\u043a\u0440\u0430\u043d\u0430.png`,
	])
		cases.push([`${type} ${path}`, media(type, path), null]);
	for (const path of [
		"javascript:alert(1)//embed",
		"data:text/html,x",
		"//evil.test/x",
		"resource/a\u0000.png",
		"resource/a\u007f.png",
		"resource/a\\b.png",
	])
		cases.push([`${type} unsafe ${path}`, media(type, path), "document"]);
}
let deep: unknown = { type: "paragraph" };
for (let i = 0; i < 52; i++) deep = { type: "doc", content: [deep] };
cases.push(["depth limit", withDocument(deep), "document"]);
test.each(cases)("client validates content and client/server metadata rules agree: %s", (_name, widget, expected) => {
	expect(clientValidate(widget)).toBe(expected);
	const metadata = { ...widget, props: { title: widget.props.title } };
	expect(serverValidate(metadata)).toBe(clientValidate({ ...widget, props: metadata.props }));
});
test.each([id, "wrong", "../escape", "", null])("widget identifiers agree: %s", (value) =>
	expect(serverId(value)).toBe(clientId(value)),
);
test.each([
	"My video.mp4",
	"\u0441\u043d\u0438\u043c\u043e\u043a.png",
	"../escape",
	"a/b",
	"a\\b",
	"a\u0000.png",
	"",
	null,
])("resource names agree: %s", (value) => expect(serverName(value)).toBe(clientName(value)));
test("client and server hash documents identically regardless of enumeration order", () => {
	const docs = [
		{ id, markdown: "# Text", resources: { "b.png": "Yg==", "a.png": "YQ==" } },
		{ id: "22345678-1234-1234-1234-123456789abc", markdown: "Second", resources: {} },
	];
	expect(serverHash(docs)).toBe(clientHash(docs));
	expect(serverHash([...docs].reverse())).toBe(clientHash(docs));
});
test.each(["YQ==", "invalid base64"])("document transport validation agrees: %s", (bytes) => {
	const items = [{ type: "widget", widget: "content", id }];
	const docs = [{ id, markdown: "Text", resources: { "My image.png": bytes } }];
	expect(serverDocuments(docs, items)).toBe(clientDocuments(docs, items));
	expect(serverDocuments(docs, items)).toBe(bytes === "YQ==");
	expect(serverDocuments([...docs, ...docs], items)).toBe(false);
});

test.each(["CON.png", "NUL", "COM1.txt", "LPT²", "Report 10:30.png", "a*b.png", "trailing.", "trailing "])(
	"client and server reject non-portable resource names: %s",
	(name) => {
		expect(clientName(name)).toBe(false);
		expect(serverName(name)).toBe(false);
	},
);

test("client and server reject resources that collide on case-insensitive filesystems", () => {
	const items = [{ type: "widget", widget: "content", id }];
	const docs = [{ id, markdown: "Text", resources: { "Image.png": "YQ==", "image.png": "Yg==" } }];
	expect(clientDocuments(docs, items)).toBe(false);
	expect(serverDocuments(docs, items)).toBe(false);
});

test.each([
	null,
	{},
	{ id, markdown: "text", resources: {} },
	{ id, markdown: "text", resources: { "a.png": "YQ==" } },
	{ id, markdown: "text", resources: { "a.png": "bad!" } },
])("single document validation agrees: %j", (doc) => {
	expect(serverDocument(doc)).toBe(clientDocument(doc));
});

test("client and server read text block ids from a layout that was not validated", () => {
	const items = [
		{ type: "section", id: "broken" },
		{ type: "section", id: "nested", items: [{ type: "widget", widget: "content", id }] },
		{ type: "widget", widget: "html", id: "22345678-1234-1234-1234-123456789abc" },
	];
	expect(serverContentIds(items)).toEqual([id]);
	expect(clientContentIds(items)).toEqual([id]);
});
