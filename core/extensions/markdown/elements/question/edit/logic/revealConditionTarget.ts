import { editName } from "@ext/markdown/elements/question/consts";
import type { ConditionLinkTarget } from "@ext/markdown/elements/question/edit/logic/conditions";
import type { Editor } from "@tiptap/core";

const FOUND_CLASS = "is-found-article-element";

type RevealKind = ConditionLinkTarget["kind"];

const prefersReducedMotion = () =>
	typeof window !== "undefined" && !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

const flash = (element: HTMLElement) => {
	element.classList.add(FOUND_CLASS);
	element.addEventListener("animationend", () => element.classList.remove(FOUND_CLASS), { once: true });
};

const cardOf = (editor: Editor, pos: number, kind: RevealKind) => {
	const dom = editor.view.nodeDOM(pos);
	if (!(dom instanceof HTMLElement)) return null;
	return dom.querySelector<HTMLElement>(kind === "question" ? ".question" : ".answer") ?? dom;
};

/**
 * Moves the caret into the first node's opening paragraph — a selection-only transaction, the document stays
 * as is — scrolls to it and flashes every node.
 */
const revealNodes = (editor: Editor, nodes: { pos: number; kind: RevealKind }[]) => {
	if (!editor || editor.isDestroyed || !nodes.length) return;
	const [first] = nodes;
	if (!editor.state.doc.nodeAt(first.pos)) return;

	editor
		.chain()
		.setTextSelection(first.pos + 2)
		.focus(undefined, { scrollIntoView: false })
		.run();

	const reduced = prefersReducedMotion();
	cardOf(editor, first.pos, first.kind)?.scrollIntoView({ block: "center", behavior: reduced ? "auto" : "smooth" });
	if (reduced) return;
	for (const node of nodes) {
		const card = cardOf(editor, node.pos, node.kind);
		if (card) flash(card);
	}
};

export const revealConditionTarget = (editor: Editor, target: ConditionLinkTarget) =>
	revealNodes(editor, [{ pos: target.pos, kind: target.kind }]);

/** Reveals the source answers a condition refers to; only live answers are found, a deleted one is skipped. */
export const revealConditionSources = (editor: Editor, answerIds: readonly string[]) => {
	if (!editor || editor.isDestroyed) return;
	const wanted = new Set(answerIds);
	const nodes: { pos: number; kind: RevealKind }[] = [];
	editor.state.doc.descendants((node, pos) => {
		if (nodes.length === wanted.size) return false;
		if (node.type.name === "questionAnswer" && wanted.has(node.attrs.answerId)) nodes.push({ pos, kind: "answer" });
		return node.type.name !== "questionAnswer";
	});
	revealNodes(editor, nodes);
};

export const revealQuestion = (editor: Editor, questionId: string) => {
	if (!editor || editor.isDestroyed) return;
	let found: number | null = null;
	editor.state.doc.descendants((node, pos) => {
		if (found !== null) return false;
		if (node.type.name !== editName) return true;
		if (node.attrs.id === questionId) found = pos;
		return false;
	});
	if (found !== null) revealNodes(editor, [{ pos: found, kind: "question" }]);
};
