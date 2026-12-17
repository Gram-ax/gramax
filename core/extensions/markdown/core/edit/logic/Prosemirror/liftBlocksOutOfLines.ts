import { MARKDOC_NODES } from "@ext/markdown/elements/md/model/markdocNodes";

// biome-ignore lint/suspicious/noExplicitAny: token type is not yet defined
type Token = any;

const LINE_CLOSE: Record<string, string> = { paragraph_open: "paragraph_close", heading_open: "heading_close" };

export const liftOut = (token: Token): Token => Object.assign(token, { liftOut: true });

const isLifted = (token: Token) => token?.liftOut === true;

const isBlank = (token: Token) =>
	token.type === "softbreak" || token.type === "hardbreak" || (token.type === "text" && !token.content?.trim());

const withTrimmedEdges = (run: Token[]): Token[] =>
	run.map((child, index) => {
		if (child.type !== "text") return child;
		let content: string = child.content;
		if (index === 0) content = content.trimStart();
		if (index === run.length - 1) content = content.trimEnd();
		return content === child.content ? child : { ...child, content };
	});

const opensListItem = (token: Token) => /list_item_open$/.test(token?.type ?? "");

const emptyParagraph = (): Token[] => [
	{ type: "paragraph_open", tag: "p" },
	{ type: "inline", tag: "", children: [], content: "" },
	{ type: "paragraph_close", tag: "p" },
];

const splitLine = (open: Token, inline: Token, close: Token, previous: Token): Token[] => {
	const tokens: Token[] = [];
	if (opensListItem(previous) && isLifted(inline.children.find((child: Token) => !isBlank(child))))
		tokens.push(open, { ...inline, children: [] }, close);
	let run: Token[] = [];
	let lineOpen = open;
	let lineClose = close;
	const flushRun = () => {
		if (run.some((child) => !isBlank(child))) {
			tokens.push(lineOpen, { ...inline, children: withTrimmedEdges(run) }, lineClose);
			lineOpen = { type: "paragraph_open", tag: "p" };
			lineClose = { type: "paragraph_close", tag: "p" };
		}
		run = [];
	};
	for (const child of inline.children) {
		if (!isLifted(child)) {
			run.push(child);
			continue;
		}
		flushRun();
		tokens.push(child);
	}
	flushRun();
	return tokens;
};

const liftBlocksOutOfLines = (tokens: Token[]): Token[] => {
	const lifted: Token[] = [];
	for (let index = 0; index < tokens.length; index++) {
		const [open, inline, close] = tokens.slice(index, index + 3);
		const holdsBlock =
			LINE_CLOSE[open?.type] === close?.type && inline?.type === "inline" && inline.children?.some(isLifted);
		if (!holdsBlock) {
			if (opensListItem(lifted.at(-1)) && MARKDOC_NODES[open?.type]?.block) lifted.push(...emptyParagraph());
			lifted.push(open);
			continue;
		}
		lifted.push(...splitLine(open, inline, close, lifted.at(-1)));
		index += 2;
	}
	return lifted;
};

export default liftBlocksOutOfLines;
