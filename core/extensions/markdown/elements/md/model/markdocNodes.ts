import ElementGroups from "@ext/markdown/core/element/ElementGroups";

export interface MarkdocNode {
	tag: string;
	render?: string;
	block?: boolean;
	markup: string[];
	attrs: string[];
}

const renderName = (tag: string) => tag[0].toUpperCase() + tag.slice(1);
const inline = (tag: string, markup: string[], attrs = markup): MarkdocNode => ({
	tag,
	render: renderName(tag),
	markup,
	attrs,
});
const block = (tag: string, markup: string[], attrs: string[]): MarkdocNode => ({
	tag,
	render: renderName(tag),
	block: true,
	markup,
	attrs,
});

export const MARKDOC_NODES: Record<string, MarkdocNode> = {
	kbd: inline("kbd", ["text"]),
	cmd: inline("cmd", ["text", "icon", "color"]),
	who: inline("who", ["text"]),
	when: inline("when", ["text"]),
	module: inline("module", ["id"]),
	issue: inline("issue", ["id"]),
	see: inline("see", ["link", "name", "lang"]),
	alfa: inline("alfa", []),
	beta: inline("beta", []),
	property: { ...inline("property", ["id", "value"]), render: "property" },
	term: inline("term", ["code", "title"], ["title", "summary", "url", "children"]),
	formula: inline("formula", ["content"], ["content", "latex"]),
	formulaBlock: block("formula", ["content"], ["content", "latex"]),
	include: block("include", ["path", "gratings"], ["path", "content", "error"]),
	"db-diagram": block("db-diagram", ["path", "tags", "moreTags"], ["src", "tags", "primary"]),
	"db-table": block("db-table", ["name", "path"], ["object", "error"]),
	"img-h": block("img-h", ["imageFirst", "imageSecond"], ["postfix", "images"]),
	"img-v": block("img-v", ["imageFirst", "imageSecond"], ["postfix", "images"]),
	variable: { ...inline("variable", ["name"], ["value"]), render: undefined },
	annotation: { ...inline("annotation", ["info"], []), render: undefined },
	markup: { ...inline("markup", [], []), render: undefined },
};

export const MARKDOC_INLINE_NODE_TYPES = Object.keys(MARKDOC_NODES).filter((type) => !MARKDOC_NODES[type].block);
export const MARKDOC_BLOCK_NODE_TYPES = Object.keys(MARKDOC_NODES).filter((type) => MARKDOC_NODES[type].block);

const MARKDOC_NODE_TYPES = new Set(Object.keys(MARKDOC_NODES));

export const isMarkdocNode = (type: string) => MARKDOC_NODE_TYPES.has(type);

export const isMarkdocTag = (tag: string) => Object.values(MARKDOC_NODES).some((node) => node.tag === tag);

export const markdocNodeType = (tag: string, block = false) =>
	Object.keys(MARKDOC_NODES).find(
		(type) => MARKDOC_NODES[type].tag === tag && !!MARKDOC_NODES[type].block === block,
	) ?? Object.keys(MARKDOC_NODES).find((type) => MARKDOC_NODES[type].tag === tag);

export const getMarkdocNodeSchemas = () =>
	Object.fromEntries(
		Object.entries(MARKDOC_NODES).map(([type, node]) => [
			type,
			{
				group: node.block ? ElementGroups.block : ElementGroups.inline,
				...(node.block ? {} : { inline: true }),
				atom: true,
				attrs: Object.fromEntries(["markupAttrs", ...node.attrs].map((name) => [name, { default: null }])),
			},
		]),
	);

export const withMarkdocNodeComponents = <M extends Record<string, unknown>>(
	components: M,
	only?: "inline" | "block",
): M => ({
	...components,
	...Object.fromEntries(
		Object.entries(MARKDOC_NODES)
			.filter(([, node]) => !only || (only === "block") === !!node.block)
			.filter(([, node]) => node.render && components[node.render] !== undefined)
			.map(([type, node]) => [type, components[node.render]]),
	),
});
