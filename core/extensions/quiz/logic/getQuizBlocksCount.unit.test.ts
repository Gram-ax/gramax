import { getQuizBlocksCount } from "@ext/quiz/logic/getQuizBlocksCount";
import type { JSONContent } from "@tiptap/react";

const title = { type: "paragraph", content: [{ type: "text", text: "Title" }] };
const answer = (answerId: string, type: string, attrs: Record<string, unknown> = {}) => ({
	type: "questionAnswer",
	attrs: { answerId, type, correct: null, ...attrs },
	content: [{ type: "paragraph" }],
});
const question = (id: string, type: string, attrs: Record<string, unknown>, answers: JSONContent[] = []) => ({
	type: "question",
	attrs: { id, type, ...attrs },
	content: [title, ...answers],
});

const doc = (...questions: JSONContent[]): JSONContent => ({ type: "doc", content: questions });

describe("getQuizBlocksCount", () => {
	test("counts every question that has a correct answer, whatever its type", () => {
		const content = doc(
			question("one", "one", {}, [
				answer("a", "radio", { correct: true }),
				answer("b", "radio", { correct: false }),
			]),
			question("many", "many", {}, [answer("c", "checkbox", { correct: true })]),
			question("number", "number", { correctValue: 4 }, [answer("d", "number")]),
			question("slider", "slider", { correctValue: 0 }, [answer("e", "slider")]),
			question("scale", "scale", { correctValue: 7 }, [answer("f", "scale")]),
			question("rating", "rating", { correctValue: 4, correctMax: 5 }, [answer("g", "rating")]),
			question("ranking", "ranking", { correctOrder: true }, [answer("h", "ranking"), answer("i", "ranking")]),
			question("matrix", "matrix", {}, [
				answer("j", "matrix", { correctColumn: "c1" }),
				answer("k", "matrix", { correctColumn: "c2" }),
			]),
		);

		expect(getQuizBlocksCount(content)).toBe(8);
	});

	test("skips questions without a correct answer", () => {
		const content = doc(
			question("one", "one", {}, [answer("a", "radio", { correct: false })]),
			question("text", "text", {}, [answer("b", "text")]),
			question("slider", "slider", {}, [answer("c", "slider")]),
			question("ranking", "ranking", {}, [answer("d", "ranking")]),
			question("matrix", "matrix", {}, [answer("e", "matrix", { correctColumn: "c1" }), answer("f", "matrix")]),
		);

		expect(getQuizBlocksCount(content)).toBe(0);
	});
});
