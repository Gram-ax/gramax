import { editName } from "@ext/markdown/elements/question/consts";
import type { Node } from "@tiptap/pm/model";
import { AttrStep, type Transform } from "@tiptap/pm/transform";

export interface EditorQuizQuestion {
	id: string;
	title: string;
	required: boolean;
}

export const collectEditorQuestions = (doc: Node): EditorQuizQuestion[] => {
	const questions: EditorQuizQuestion[] = [];
	doc.descendants((node) => {
		if (node.type.name !== editName) return true;
		questions.push({
			id: node.attrs.id,
			title: node.firstChild?.textContent.trim() ?? "",
			required: !!node.attrs.required,
		});
		return false;
	});
	return questions;
};

export const isSameQuestionList = (a: EditorQuizQuestion[], b: EditorQuizQuestion[]) =>
	a.length === b.length &&
	a.every((question, index) => {
		const other = b[index];
		return question.id === other.id && question.title === other.title && question.required === other.required;
	});

const isQuestion = (node: Node | null | undefined) => node?.type.name === editName;

const hasQuestionAt = (doc: Node, from: number, to: number) => {
	let found = false;
	doc.nodesBetween(from, Math.min(to, doc.content.size), (node) => {
		if (found) return false;
		found = isQuestion(node);
		return !found;
	});
	return found;
};

export const touchesQuestions = (tr: Transform): boolean =>
	tr.steps.some((step, index) => {
		const before = tr.docs[index];
		if (step instanceof AttrStep) return isQuestion(before.nodeAt(step.pos));
		const after = tr.docs[index + 1] ?? tr.doc;
		let touched = false;
		step.getMap().forEach((oldStart, oldEnd, newStart, newEnd) => {
			touched ||= hasQuestionAt(before, oldStart, oldEnd) || hasQuestionAt(after, newStart, newEnd);
		});
		return touched;
	});
