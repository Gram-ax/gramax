import { CITATION_PLACEHOLDER_REGEX } from "@ext/serach/types";
import type { JSONContent } from "@tiptap/core";

const superscriptDigits = "⁰¹²³⁴⁵⁶⁷⁸⁹";
const toSuperscript = (n: number): string =>
	String(n)
		.split("")
		.map((d) => superscriptDigits[Number(d)])
		.join("");

const text = (value: string): JSONContent => ({ type: "text", text: value });

const splitCitations = (value: string): JSONContent[] | null => {
	CITATION_PLACEHOLDER_REGEX.lastIndex = 0;

	const result: JSONContent[] = [];
	let lastIndex = 0;

	for (
		let match = CITATION_PLACEHOLDER_REGEX.exec(value);
		match !== null;
		match = CITATION_PLACEHOLDER_REGEX.exec(value)
	) {
		const [full, indexStr, rawLogicPath, relativePath] = match;
		const index = Number(indexStr);
		const logicPath = rawLogicPath.replace(/[​⁠]/g, "");
		if (match.index > lastIndex) result.push(text(value.slice(lastIndex, match.index)));
		result.push({
			type: "ChatLink",
			attrs: { index, href: `/${logicPath}`, resourcePath: relativePath },
			content: [text(`${toSuperscript(index)}↗`)],
		});
		lastIndex = match.index + full.length;
	}

	if (lastIndex === 0) return null;
	if (lastIndex < value.length) result.push(text(value.slice(lastIndex)));
	return result;
};

const transformNode = (node: JSONContent): JSONContent[] => {
	if (node.type === "text") return splitCitations(node.text) ?? [node];
	if (!node.content) return [node];
	return [{ ...node, content: node.content.flatMap(transformNode) }];
};

const chatCitations = (root: JSONContent): JSONContent => transformNode(root)[0];

export default chatCitations;
