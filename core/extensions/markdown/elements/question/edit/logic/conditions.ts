import { hasOptions } from "@ext/markdown/elements/question/logic/questionTypeTraits";
import type { QuestionType } from "@ext/markdown/elements/question/types";
import type { Node } from "@tiptap/pm/model";

export interface ConditionParent {
	id: string;
	title: string;
	ordinal: number;
	answers: { id: string; title: string }[];
}

export interface ConditionTarget {
	ordinal: number;
	title: string;
	answerTitle?: string;
}

export interface UserQuestion {
	id: string;
	title: string;
	ordinal: number;
}

export interface ConditionLinkTarget extends ConditionTarget {
	kind: "question" | "answer";
	nodeId: string;
	questionId: string;
	pos: number;
}

export type ConditionLinks = ReadonlyMap<string, readonly ConditionLinkTarget[]>;

const isQuestion = (node: Node) => node.type.name === "question";
const isAnswer = (node: Node) => node.type.name === "questionAnswer";
const isConditionSource = (question: Node) => hasOptions(question.attrs.type as QuestionType);
const questionTitle = (question: Node) => question.firstChild?.textContent ?? "";

const readAnswers = (question: Node) => {
	const answers: ConditionParent["answers"] = [];
	question.forEach((child) => {
		if (isAnswer(child)) answers.push({ id: child.attrs.answerId, title: child.textContent });
	});
	return answers;
};

const forEachQuestion = (doc: Node, to: number, visit: (question: Node, pos: number, ordinal: number) => void) => {
	let ordinal = 0;
	doc.nodesBetween(0, to, (node, pos) => {
		if (!isQuestion(node)) return true;
		ordinal++;
		visit(node, pos, ordinal);
		return false;
	});
};

export const getConditionParents = (doc: Node, pos: number): ConditionParent[] => {
	const parents: ConditionParent[] = [];
	forEachQuestion(doc, pos, (question, questionPos, ordinal) => {
		if (questionPos + question.nodeSize > pos || !isConditionSource(question)) return;
		parents.push({
			id: question.attrs.id,
			title: questionTitle(question),
			ordinal,
			answers: readAnswers(question),
		});
	});
	return parents;
};

export const getUserQuestions = (doc: Node): UserQuestion[] => {
	const questions: UserQuestion[] = [];
	forEachQuestion(doc, doc.content.size, (question, _, ordinal) => {
		if (question.attrs.type === "user")
			questions.push({ id: question.attrs.id, title: questionTitle(question), ordinal });
	});
	return questions;
};

export const getConditionTarget = (doc: Node, pos: number): ConditionTarget | null => {
	const node = doc.nodeAt(pos);
	if (!node) return null;
	const answer = isAnswer(node);
	const resolved = doc.resolve(pos);
	const question = answer ? resolved.parent : node;
	const questionPos = answer ? resolved.before() : pos;

	let ordinal = 0;
	forEachQuestion(doc, questionPos + 1, (_, __, current) => {
		ordinal = current;
	});

	return { ordinal, title: questionTitle(question), answerTitle: answer ? node.textContent : undefined };
};

/** Source answers count only when they belong to an option question above the target, as in `getConditionParents`. */
export const buildConditionLinks = (doc: Node): ConditionLinks => {
	const links = new Map<string, ConditionLinkTarget[]>();
	const sources = new Set<string>();

	const link = (showIf: string[] | null, target: ConditionLinkTarget) => {
		for (const answerId of new Set(showIf ?? [])) {
			if (!sources.has(answerId)) continue;
			const targets = links.get(answerId) ?? [];
			targets.push(target);
			links.set(answerId, targets);
		}
	};

	forEachQuestion(doc, doc.content.size, (question, pos, ordinal) => {
		const base = { questionId: question.attrs.id, ordinal, title: questionTitle(question) };
		link(question.attrs.showIf, { ...base, kind: "question", nodeId: question.attrs.id, pos });

		if (!isConditionSource(question)) return;
		question.forEach((child, offset) => {
			if (!isAnswer(child)) return;
			link(child.attrs.showIf, {
				...base,
				kind: "answer",
				nodeId: child.attrs.answerId,
				pos: pos + 1 + offset,
				answerTitle: child.textContent,
			});
		});
		for (const answer of readAnswers(question)) sources.add(answer.id);
	});

	return links;
};
