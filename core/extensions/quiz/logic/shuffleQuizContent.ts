import { orderAfterSources } from "@ext/quiz/logic/orderAfterSources";
import { placeQuestions } from "@ext/quiz/logic/placeQuestions";
import { parseShowIf } from "@ext/quiz/logic/showIf";

interface QuizNode {
	type: "question" | "questionAnswer";
	attrs: Record<string, unknown>;
	content?: unknown[];
}

const isNode = (node: unknown, type: QuizNode["type"]): node is QuizNode =>
	typeof node === "object" && node !== null && "type" in node && node.type === type && "attrs" in node;

const isQuestion = (node: unknown) => isNode(node, "question");
const isAnswer = (node: unknown) => isNode(node, "questionAnswer");

export const shuffled = <T>(items: readonly T[], random = Math.random): T[] => {
	const copy = [...items];
	for (let i = copy.length - 1; i > 0; i--) {
		const j = Math.floor(random() * (i + 1));
		[copy[i], copy[j]] = [copy[j], copy[i]];
	}
	return copy;
};

const shuffleAnswers = (question: QuizNode, random: () => number): QuizNode => {
	if (!question.attrs.shuffle && !question.attrs.correctOrder) return question;
	const content = question.content ?? [];
	const answers = shuffled(content.filter(isAnswer), random);
	let next = 0;
	return { ...question, content: content.map((child) => (isAnswer(child) ? answers[next++] : child)) };
};

const mapQuestions = (node: unknown, map: (question: QuizNode) => QuizNode): unknown => {
	if (Array.isArray(node)) return node.map((child) => mapQuestions(child, map));
	if (isQuestion(node)) return map(node as QuizNode);
	if (typeof node !== "object" || node === null) return node;
	const key = "children" in node ? "children" : "content" in node ? "content" : null;
	if (!key || !Array.isArray(node[key])) return node;
	return { ...node, [key]: (node[key] as unknown[]).map((child) => mapQuestions(child, map)) };
};

const toConditional = (question: QuizNode) => ({
	id: question.attrs.id as string,
	showIf: parseShowIf(question.attrs.showIf),
	answers: Object.fromEntries(
		(question.content ?? [])
			.filter(isAnswer)
			.map((answer: QuizNode) => [answer.attrs.answerId as string, { showIf: parseShowIf(answer.attrs.showIf) }]),
	),
});

const shuffleBetweenPinned = (questions: QuizNode[], random: () => number) => {
	const order: string[] = [];
	let segment: QuizNode[] = [];
	const flush = () => {
		const conditional = Object.fromEntries(segment.map((question) => [question.attrs.id, toConditional(question)]));
		// Visibility is computed in one pass over the question order, so every condition has to point back.
		order.push(...orderAfterSources(shuffled(Object.keys(conditional), random), conditional));
		segment = [];
	};
	for (const question of questions) {
		if (!question.attrs.pinned) {
			segment.push(question);
			continue;
		}
		flush();
		order.push(question.attrs.id as string);
	}
	flush();
	return order;
};

export const shuffleQuizContent = <T>(tree: T, shuffleQuestions: boolean, random = Math.random): T => {
	const questions: QuizNode[] = [];
	const withAnswers = mapQuestions(tree, (question) => {
		const next = shuffleAnswers(question, random);
		questions.push(next);
		return next;
	}) as T;
	if (!shuffleQuestions || questions.length < 2) return withAnswers;

	return placeQuestions(withAnswers, shuffleBetweenPinned(questions, random));
};
