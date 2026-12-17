import { MARKDOC_NODES } from "@ext/markdown/elements/md/model/markdocNodes";
import type { ContentNode, ContentWidgetLayoutItem } from "../WorkspaceConfig";
import { checkLinkUrl, checkSize, checkTitle, firstError, type WidgetError } from "./validation";
import { isWidgetId } from "./widgetFiles";

const nodes = new Set([
	"doc",
	"paragraph",
	"text",
	"hard_break",
	"heading",
	"bulletList",
	"orderedList",
	"listItem",
	"horizontal_rule",
	"table",
	"tableRow",
	"tableCell",
	"code_block",
	"note",
	"noteTitle",
	"taskList",
	"br",
	"soft_break",
	"image",
	"inlineImage",
	"gallery",
	"icon",
	"drawio",
	"diagrams",
	"openapi",
	"openApi",
	"video",
	"cut",
	"inlineCut",
	"inlineCut_component",
	"tabs",
	"tab",
	"html",
	"HTML",
	"blockHtmlTag",
	"inlineHtmlTag",
	...Object.keys(MARKDOC_NODES),
	"inlineProperty",
	"inline-property",
	"view",
	"fragment",
	"unsupported",
	"alert",
	"sourceComment",
	"inlineSourceComment",
	"source-comment",
	"inline-source-comment",
	"gitConflict",
	"gitConflictMineSide",
	"gitConflictBaseSide",
	"gitConflictIncomingSide",
]);
const marks = new Set([
	"strong",
	"em",
	"s",
	"code",
	"link",
	"highlight",
	"color",
	"fragment-link",
	"file",
	"suggestion",
	"comment",
]);

export const validContentNode = (node: ContentNode, depth = 0): boolean => {
	if (!node || typeof node !== "object" || depth > 50 || !nodes.has(node.type)) return false;
	if (node.type === "text" && (typeof node.text !== "string" || !node.text.length)) return false;
	if (node.type === "heading" && ![1, 2, 3, 4, 5, 6].includes(node.attrs?.level as number)) return false;
	if (node.type === "video" && !safeMediaPath(node.attrs?.path)) return false;
	if (["image", "inlineImage"].includes(node.type) && !safeMediaPath(node.attrs?.src)) return false;
	if (
		node.marks !== undefined &&
		(!Array.isArray(node.marks) ||
			!node.marks.every(
				(mark) =>
					mark &&
					marks.has(mark.type) &&
					(mark.type !== "link" ||
						(checkLinkUrl(mark.attrs?.href) === null &&
							(!mark.attrs?.newHref || checkLinkUrl(mark.attrs.newHref) === null))),
			))
	)
		return false;
	return (
		(node.content === undefined ||
			(Array.isArray(node.content) && node.content.every((child) => validContentNode(child, depth + 1)))) &&
		validAttrNodes(node.attrs?.content, depth) &&
		validAttrNodes(node.attrs?.children, depth)
	);
};

const validAttrNodes = (children: unknown, depth: number): boolean =>
	children === null ||
	typeof children !== "object" ||
	(Array.isArray(children)
		? children.every((child) => validContentNode(child as ContentNode, depth + 1))
		: validContentNode(children as ContentNode, depth + 1));

const safeMediaPath = (path: unknown): boolean =>
	typeof path === "string" &&
	!Array.from(path).some(
		(character) =>
			character.charCodeAt(0) < 32 || character.charCodeAt(0) === 127 || character.charCodeAt(0) === 92,
	) &&
	!path.startsWith("//") &&
	(!/^[^/]*:/.test(path) || path.startsWith("https://"));

export const validateContentWidget = ({ id, w, h, props }: ContentWidgetLayoutItem): WidgetError =>
	firstError(
		isWidgetId(id) ? null : "id",
		checkSize(w, h),
		checkTitle(props.title),
		props.document === undefined ||
			(props.document && props.document.type === "doc" && validContentNode(props.document))
			? null
			: "document",
	);
