import { getStoredQuestionsByContent } from "./getStoredQuestionsByContent";

const tag = (name: string, attributes: object, children: unknown[]) => ({
	// biome-ignore lint/style/useNamingConvention: markdoc Tag protocol field
	$$mdtype: "Tag",
	name,
	attributes,
	children,
});

const question = (attrs: object, content: unknown[]) => ({ type: "question", attrs, content });
const answer = (answerId: string, content: unknown[]) => ({ type: "questionAnswer", attrs: { answerId }, content });

describe("getStoredQuestionsByContent", () => {
	test("reads question and option titles from the docportal render tree, where text is a plain string", () => {
		const tree = tag("article", {}, [
			question({ id: "city", type: "select", required: true }, [
				tag("p", {}, ["Город"]),
				answer("msk", [tag("p", {}, ["Москва"])]),
				answer("kzn", [tag("p", {}, [tag("strong", {}, ["Ка"]), "зань"])]),
			]),
		]);

		const city = getStoredQuestionsByContent(tree as never).city;

		expect(city.title).toBe("Город");
		expect(Object.values(city.answers).map((a) => a.title)).toEqual(["Москва", "Казань"]);
	});

	test("still reads titles from editor JSON", () => {
		const tree = {
			type: "doc",
			content: [
				question({ id: "q", type: "one" }, [
					{ type: "paragraph", content: [{ type: "text", text: "Вопрос" }] },
					answer("a", [{ type: "paragraph", content: [{ type: "text", text: "Да" }] }]),
				]),
			],
		};

		const q = getStoredQuestionsByContent(tree as never).q;

		expect(q.title).toBe("Вопрос");
		expect(q.answers.a.title).toBe("Да");
	});

	test("reads showIf of a question and of an option, undefined without it", () => {
		const tree = tag("article", {}, [
			question({ id: "q", type: "select", showIf: "msk" }, [
				tag("p", {}, ["Офис"]),
				{ type: "questionAnswer", attrs: { answerId: "a", showIf: ["kzn"] }, content: [] },
				answer("b", []),
			]),
			question({ id: "plain", type: "one" }, [tag("p", {}, ["Вопрос"]), answer("c", [])]),
		]);

		const questions = getStoredQuestionsByContent(tree as never);

		expect(questions.q.showIf).toEqual(["msk"]);
		expect(questions.q.answers.a.showIf).toEqual(["kzn"]);
		expect(questions.q.answers.b.showIf).toBeUndefined();
		expect(questions.plain.showIf).toBeUndefined();
	});

	test("numbers questions in document order", () => {
		const tree = tag("article", {}, [
			question({ id: "12", type: "one" }, [tag("p", {}, ["Первый"])]),
			tag("div", {}, [question({ id: "1", type: "text" }, [tag("p", {}, ["Второй"])])]),
		]);

		const questions = getStoredQuestionsByContent(tree as never);

		expect(questions["12"].order).toBe(0);
		expect(questions["1"].order).toBe(1);
	});
});
