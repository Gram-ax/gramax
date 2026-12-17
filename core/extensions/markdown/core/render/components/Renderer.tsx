/** biome-ignore-all lint/suspicious/noExplicitAny: it's ok */
import { readChildren, readNode } from "@ext/markdown/core/render/logic/readContent";
import type { JSONContent } from "@tiptap/core";
import type { ComponentType, ReactNode } from "react";
import React from "react";

type Component = ComponentType<unknown> | string;

const isNode = (value: unknown) => typeof (value as JSONContent)?.type === "string";

const withClassName = (attrs: Record<string, any>) => {
	if (!("class" in attrs)) return attrs;
	const { class: className, ...rest } = attrs;
	return className ? { ...rest, className } : rest;
};

const createRenderer = (components: Record<string, Component>, isPrint?: boolean) => {
	function withRenderedChildren(attrs: Record<string, any>) {
		const children = attrs.children;
		if (!isNode(children) && !(Array.isArray(children) && children.some(isNode))) return attrs;
		return { ...attrs, children: Array.isArray(children) ? children.map(render) : render(children) };
	}

	function renderRead(node: JSONContent): ReactNode {
		if (node.type === "text") return node.text;

		const renderAttrs = withRenderedChildren(withClassName(node.attrs ?? {}));
		return React.createElement(
			tagName(node.type, components),
			isPrint ? { ...renderAttrs, isPrint } : renderAttrs,
			...readChildren(node).map(renderRead),
		);
	}

	function render(node: JSONContent | JSONContent[]): ReactNode {
		if (Array.isArray(node)) return React.createElement(React.Fragment, null, ...node.map(render));
		if (!node) return null;
		const read = readNode(node);
		return read.length === 1
			? renderRead(read[0])
			: React.createElement(React.Fragment, null, ...read.map(renderRead));
	}

	return { render, renderRead };
};

export default function Renderer(
	mainNode: JSONContent | JSONContent[],
	{ components = {} } = {},
	isPrint?: boolean,
	onRender?: VoidFunction,
) {
	if (!mainNode) return null;
	const component = createRenderer(components, isPrint).render(mainNode);
	onRender?.();
	return component;
}

export const renderReadNodes = (nodes: JSONContent[], { components = {} } = {}): ReactNode => {
	const { renderRead } = createRenderer(components);
	return React.createElement(React.Fragment, null, ...nodes.map(renderRead));
};

function tagName(name: string, components: Record<string, Component>): Component {
	return typeof name !== "string" ? "div" : (components[name] ?? name);
}
