import { isTextNode } from "@ext/markdown/core/render/logic/readContent";
import { formatSecretName } from "@ext/markdown/elements/secret/edit/logic/secretFields";
import { findSecretMatches, SECRET_HIGHLIGHT_CLASS } from "@ext/markdown/elements/secret/edit/logic/secretMatch";
import type { JSONContent } from "@tiptap/core";

const SKIP_TYPES = new Set(["pre", "code"]);

const text = (value: string): JSONContent => ({ type: "text", text: value });

/** Returns the split parts if `value` contains a secret, or null if it does not. */
export const splitSecrets = (value: string, knownNames: readonly string[]): JSONContent[] | null => {
	const parts: JSONContent[] = [];
	let lastIndex = 0;

	for (const match of findSecretMatches(value, knownNames)) {
		if (match.index > lastIndex) parts.push(text(value.slice(lastIndex, match.index)));
		parts.push({
			type: "span",
			attrs: { class: SECRET_HIGHLIGHT_CLASS },
			content: [text(formatSecretName(match.name))],
		});
		lastIndex = match.index + match.length;
	}

	if (lastIndex === 0) return null;
	if (lastIndex < value.length) parts.push(text(value.slice(lastIndex)));
	return parts;
};

const transformSecretNode = (node: JSONContent, knownNames: readonly string[]): JSONContent[] => {
	if (isTextNode(node)) return splitSecrets(node.text, knownNames) ?? [node];
	if (SKIP_TYPES.has(node.type) || !node.content) return [node];
	return [{ ...node, content: node.content.flatMap((child) => transformSecretNode(child, knownNames)) }];
};

/** Walks an already-parsed chat message and highlights `${NAME.field}` secret references for display in chat. */
export const highlightSecretsInChatMessage = (node: JSONContent, knownNames: readonly string[]): JSONContent =>
	transformSecretNode(node, knownNames)[0];
