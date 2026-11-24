import {
	buildConditionLinks,
	type ConditionLinks,
	type ConditionLinkTarget,
} from "@ext/markdown/elements/question/edit/logic/conditions";
import type { Node, ResolvedPos } from "@tiptap/pm/model";
import { type EditorState, Plugin, PluginKey, type Transaction } from "@tiptap/pm/state";
import { AttrStep, ReplaceAroundStep, ReplaceStep, type Step } from "@tiptap/pm/transform";

/** `none` — no question is touched; `text` — text inside one textblock of a question; `structure` — anything else. */
type LinksChange = "none" | "text" | "structure";

const SEVERITY: Record<LinksChange, number> = { none: 0, text: 1, structure: 2 };

const isQuestion = (node: Node) => node.type.name === "question";
const isQuizNode = (node: Node) => isQuestion(node) || node.type.name === "questionAnswer";

const insideQuestion = (pos: ResolvedPos) => {
	for (let depth = pos.depth; depth > 0; depth--) if (isQuestion(pos.node(depth))) return true;
	return false;
};

const touchesQuestion = (doc: Node, from: number, to: number) => {
	if (insideQuestion(doc.resolve(from)) || insideQuestion(doc.resolve(to))) return true;
	let found = false;
	doc.nodesBetween(from, to, (node) => {
		if (found) return false;
		found = isQuestion(node);
		return !found;
	});
	return found;
};

const withinOneTextblock = (doc: Node, from: number, to: number) => {
	const start = doc.resolve(from);
	return start.parent.isTextblock && start.sameParent(doc.resolve(to));
};

const classifyStep = (step: Step, before: Node, after: Node): LinksChange => {
	if (step instanceof AttrStep) {
		const node = before.nodeAt(step.pos);
		return node && isQuizNode(node) ? "structure" : "none";
	}
	if (!(step instanceof ReplaceStep || step instanceof ReplaceAroundStep)) return "none";

	let change: LinksChange = "none";
	step.getMap().forEach((oldStart, oldEnd, newStart, newEnd) => {
		if (change === "structure") return;
		if (!touchesQuestion(before, oldStart, oldEnd) && !touchesQuestion(after, newStart, newEnd)) return;
		const text =
			step instanceof ReplaceStep &&
			withinOneTextblock(before, oldStart, oldEnd) &&
			withinOneTextblock(after, newStart, newEnd);
		change = text ? "text" : "structure";
	});
	return change;
};

const classifyTransaction = (tr: Transaction): LinksChange => {
	let change: LinksChange = "none";
	for (let i = 0; i < tr.steps.length && change !== "structure"; i++) {
		const stepChange = classifyStep(tr.steps[i], tr.docs[i], tr.docs[i + 1] ?? tr.doc);
		if (SEVERITY[stepChange] > SEVERITY[change]) change = stepChange;
	}
	return change;
};

const refreshTarget = (doc: Node, target: ConditionLinkTarget, pos: number): ConditionLinkTarget | null => {
	const node = doc.nodeAt(pos);
	if (!node) return null;
	if (target.kind === "question") {
		return isQuestion(node) ? { ...target, pos, title: node.firstChild?.textContent ?? "" } : null;
	}
	const question = doc.resolve(pos).parent;
	if (!isQuestion(question)) return null;
	return { ...target, pos, title: question.firstChild?.textContent ?? "", answerTitle: node.textContent };
};

const sameTarget = (a: ConditionLinkTarget, b: ConditionLinkTarget) =>
	a.pos === b.pos && a.title === b.title && a.answerTitle === b.answerTitle;

/**
 * Shifts targets through the mapping; with `refresh`, also rereads their titles from the nodes they now point at.
 * Unchanged lists keep their identity, so answer rows subscribed to them do not re-render.
 */
const mapLinks = (links: ConditionLinks, tr: Transaction, refresh: boolean): ConditionLinks | null => {
	const mapped = new Map<string, readonly ConditionLinkTarget[]>();
	let changed = false;
	for (const [answerId, targets] of links) {
		const next: ConditionLinkTarget[] = [];
		for (const target of targets) {
			const pos = tr.mapping.map(target.pos);
			const updated = refresh ? refreshTarget(tr.doc, target, pos) : { ...target, pos };
			if (!updated) return null;
			next.push(sameTarget(updated, target) ? target : updated);
		}
		const same = next.every((target, i) => target === targets[i]);
		changed ||= !same;
		mapped.set(answerId, same ? targets : next);
	}
	return changed ? mapped : links;
};

export const updateConditionLinks = (links: ConditionLinks, tr: Transaction, doc: Node): ConditionLinks => {
	if (!tr.docChanged) return links;
	const change = classifyTransaction(tr);
	if (change === "structure") return buildConditionLinks(doc);
	return mapLinks(links, tr, change === "text") ?? buildConditionLinks(doc);
};

export const conditionLinksKey = new PluginKey<ConditionLinks>("conditionLinks");

export const conditionLinksPlugin = () =>
	new Plugin<ConditionLinks>({
		key: conditionLinksKey,
		state: {
			init: (_, state) => buildConditionLinks(state.doc),
			apply: (tr, links, _, state) => updateConditionLinks(links, tr, state.doc),
		},
	});

const NO_LINKS: ConditionLinks = new Map();

export const getConditionLinks = (state: EditorState): ConditionLinks => conditionLinksKey.getState(state) ?? NO_LINKS;
