import { type Environment, getExecutingEnvironment } from "@app/resolveModule/env";
import { span } from "@ext/loggers/opentelemetry";
import Renderer, { renderReadNodes } from "@ext/markdown/core/render/components/Renderer";
import { readChildren, readNode } from "@ext/markdown/core/render/logic/readContent";
import type { JSONContent } from "@tiptap/core";
import MarkdownIt from "markdown-it";
import React, { type ElementType, type ReactNode } from "react";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import { renderToString } from "react-dom/server";

// biome-ignore lint/suspicious/noExplicitAny: dynamic component registry requires any
type Components = Record<string, string | ((props: any) => ReactNode)>;

const { escapeHtml } = MarkdownIt().utils;
const BROWSER_ENVIRONMENTS: Environment[] = ["web", "tauri", "static"];
/** Не `typeof window`: сервер, который рисует диаграммы, поднимает себе DOM и стал бы браузером. */
const isWeb = BROWSER_ENVIRONMENTS.includes(getExecutingEnvironment());

// HTML elements that do not have a matching close tag
// Defined in the HTML standard: https://html.spec.whatwg.org/#void-elements
const voidElements = new Set([
	"area",
	"base",
	"br",
	"col",
	"embed",
	"hr",
	"img",
	"input",
	"link",
	"meta",
	"param",
	"source",
	"track",
	"wbr",
]);

// biome-ignore lint/suspicious/noExplicitAny: it's ok
const renderString = (component: any): string => {
	if (!isWeb) return renderToString(component);

	const container = document.createElement("div");
	const root = createRoot(container);

	flushSync(() => {
		root.render(component);
	});

	const html = container.innerHTML;
	root.unmount();
	container.remove();

	return html;
};

const isNode = (value: unknown): value is JSONContent =>
	typeof value === "object" && value !== null && typeof (value as JSONContent).type === "string";

const heldNodes = (value: unknown): JSONContent | JSONContent[] | null =>
	isNode(value) || (Array.isArray(value) && value.some(isNode)) ? (value as JSONContent | JSONContent[]) : null;

const shownChildren = (children: JSONContent[], attributes: Record<string, unknown>, components: Components) => {
	if (children.length) return [renderReadNodes(children, { components })];
	const held = heldNodes(attributes?.children);
	if (held) return [Renderer(held, { components })];
	return attributes && "children" in attributes ? [] : [Renderer([], { components })];
};

const renderRead = (node: JSONContent, components: Components): string => {
	if (node.type === "text") return escapeHtml(node.text ?? "");

	const { type, attrs: attributes } = node;
	const children = readChildren(node);
	const target = components[type];

	if (target && typeof target !== "string") {
		try {
			return renderString(
				React.createElement(
					target as ElementType,
					attributes,
					...shownChildren(children, attributes, components),
				),
			);
		} catch (error) {
			span()?.addEvent("component-failed", { type, error: String(error) });
			return `<div>Error rendering component ${type}</div>`;
		}
	}

	const name = typeof target === "string" ? target : type;
	let output = `<${name}`;
	for (const [k, v] of Object.entries(attributes ?? {})) output += ` ${k}="${escapeHtml(String(v))}"`;
	output += ">";
	if (voidElements.has(name)) return output;
	return `${output}${children.map((child) => renderRead(child, components)).join("")}</${name}>`;
};

export default function renderHtml(node: JSONContent | JSONContent[], { components = {} as Components } = {}): string {
	if (Array.isArray(node)) return node.map((node) => renderHtml(node, { components })).join("");
	if (!node || typeof node !== "object") return "";
	return readNode(node)
		.map((read) => renderRead(read, components))
		.join("");
}
