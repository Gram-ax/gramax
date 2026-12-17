import { ProsemirrorMarkdownParser } from "@ext/markdown/core/edit/logic/Prosemirror";
import { getSchema } from "@ext/markdown/core/edit/logic/Prosemirror/schema";
import { getTokens } from "@ext/markdown/core/edit/logic/Prosemirror/tokens";
import { Transformer } from "@ext/markdown/core/edit/logic/Prosemirror/transformer";
import MdParser from "@ext/markdown/core/Parser/MdParser/MdParser";
import Tokenizer from "@ext/markdown/core/render/logic/Markdoc/src/tokenizer";
import quizTokensTransformer from "@ext/markdown/elements/answer/edit/logic/quizTokensTransformer";
import { questionAnswer } from "@ext/markdown/elements/answer/render/models/answer";
import { question } from "@ext/markdown/elements/question/render/models/question";
import { questionColumn } from "@ext/markdown/elements/question/render/models/questionColumn";
import type { Question } from "@ext/markdown/elements/question/types";

describe("quizTokensTransformer", () => {
	test("associates answers with their question and preserves correct-answer semantics", () => {
		const tokens = [
			{ type: "question_open", attrs: { id: "first", type: "one", required: "true" } },
			{ type: "paragraph_open" },
			{ type: "text", content: "First question" },
			{ type: "questionAnswer_open", attrs: { correct: "true" } },
			{ type: "paragraph_open" },
			{ type: "text", content: "First answer" },
			{ type: "questionAnswer_close" },
			{ type: "question_close" },
			{ type: "question_open", attrs: { id: "second", type: "many" } },
			{ type: "paragraph_open" },
			{ type: "text", content: "Second question" },
			{ type: "questionAnswer_open", attrs: { correct: "false" } },
			{ type: "paragraph_open" },
			{ type: "text", content: "Second answer" },
			{ type: "questionAnswer_close" },
			{ type: "question_close" },
		];
		const transformer = {} as never;

		const firstQuestion = quizTokensTransformer({ token: tokens[0], tokens, id: 0, transformer });
		const firstAnswer = quizTokensTransformer({ token: tokens[3], tokens, id: 3, transformer });
		const secondQuestion = quizTokensTransformer({ token: tokens[8], tokens, id: 8, transformer });
		const secondAnswer = quizTokensTransformer({ token: tokens[11], tokens, id: 11, transformer });

		expect(firstQuestion.attrs).toMatchObject({
			id: "first",
			type: "one",
			required: true,
			multiple: false,
			range: false,
			showIf: null,
			title: "First question",
			isNullAnswers: false,
			min: null,
			max: null,
			step: null,
			unit: null,
			correctValue: null,
			tolerance: null,
			minLabel: null,
			maxLabel: null,
			columns: null,
		});
		expect(firstAnswer.attrs).toMatchObject({
			questionId: "first",
			title: "First answer",
			type: "radio",
			correct: true,
		});
		expect(secondQuestion.attrs).toMatchObject({
			id: "second",
			title: "Second question",
			isNullAnswers: true,
		});
		expect(secondAnswer.attrs).toMatchObject({
			questionId: "second",
			title: "Second answer",
			type: "checkbox",
			correct: null,
		});
	});

	test("select keeps option titles and becomes checkbox with multiple; date and user are untitled placeholders", () => {
		const tokens = [
			{ type: "question_open", attrs: { id: "s", type: "select", multiple: "true" } },
			{ type: "paragraph_open" },
			{ type: "text", content: "Направления" },
			{ type: "questionAnswer_open", attrs: { answerId: "a1", correct: "true" } },
			{ type: "paragraph_open" },
			{ type: "text", content: "Кредитование" },
			{ type: "questionAnswer_close" },
			{ type: "question_close" },
			{ type: "question_open", attrs: { id: "u", type: "user" } },
			{ type: "paragraph_open" },
			{ type: "text", content: "Ответственный" },
			{ type: "questionAnswer_open", attrs: { answerId: "p" } },
			{ type: "paragraph_open" },
			{ type: "paragraph_close" },
			{ type: "questionAnswer_close" },
			{ type: "question_close" },
		];
		const transformer = {} as never;

		const select = quizTokensTransformer({ token: tokens[0], tokens, id: 0, transformer });
		const option = quizTokensTransformer({ token: tokens[3], tokens, id: 3, transformer });
		const user = quizTokensTransformer({ token: tokens[8], tokens, id: 8, transformer });
		const placeholder = quizTokensTransformer({ token: tokens[11], tokens, id: 11, transformer });

		expect(select.attrs).toMatchObject({ type: "select", multiple: true, isNullAnswers: false });
		expect(option.attrs).toMatchObject({ type: "checkbox", title: "Кредитование", correct: true });
		expect(user.attrs).toMatchObject({ type: "user", multiple: false });
		expect(placeholder.attrs).toMatchObject({ type: "user", title: "", correct: null });
	});
});

describe("quizTokensTransformer ids", () => {
	const transform = (tokens: { type: string; attrs?: Record<string, string>; content?: string }[]) =>
		tokens.map((token, id) => quizTokensTransformer({ token, tokens, id, transformer: {} as never }));

	const answer = (attrs: Record<string, string>, text: string) => [
		{ type: "questionAnswer_open", attrs },
		{ type: "paragraph_open" },
		{ type: "text", content: text },
		{ type: "questionAnswer_close" },
	];

	test("gives copied answers their own ids", () => {
		const tokens = [
			{ type: "question_open", attrs: { id: "q", type: "one" } },
			...answer({ answerId: "a", correct: "true" }, "First"),
			...answer({ answerId: "a" }, "Second"),
			...answer({ answerId: "a" }, "Third"),
			...answer({ answerId: "a-1" }, "Fourth"),
			{ type: "question_close" },
		];

		const answerIds = transform(tokens)
			.filter((token) => token?.type === "questionAnswer_open")
			.map((token) => token.attrs.answerId);

		expect(answerIds[0]).toBe("a");
		expect(answerIds[3]).toBe("a-1");
		expect(new Set(answerIds).size).toBe(4);
	});

	test("gives answers without an id their own ids", () => {
		const tokens = [
			{ type: "question_open", attrs: { id: "q", type: "many" } },
			...answer({}, "First"),
			...answer({}, "Second"),
			{ type: "question_close" },
		];

		const answerIds = transform(tokens)
			.filter((token) => token?.type === "questionAnswer_open")
			.map((token) => token.attrs.answerId);

		expect(answerIds.every(Boolean)).toBe(true);
		expect(new Set(answerIds).size).toBe(2);
		expect(transform(tokens).find((t) => t?.type === "questionAnswer_open").attrs.answerId).toBe(answerIds[0]);
	});

	test("gives a copied question its own id and links its answers to it", () => {
		const tokens = [
			{ type: "question_open", attrs: { id: "q", type: "one" } },
			...answer({ answerId: "a" }, "First"),
			{ type: "question_close" },
			{ type: "question_open", attrs: { id: "q", type: "one" } },
			...answer({ answerId: "a" }, "First"),
			{ type: "question_close" },
		];

		const result = transform(tokens);
		const questionIds = [result[0].attrs.id, result[6].attrs.id];

		expect(questionIds[0]).toBe("q");
		expect(questionIds[1]).not.toBe("q");
		expect(result[1].attrs.questionId).toBe("q");
		expect(result[7].attrs.questionId).toBe(questionIds[1]);
		expect(result[7].attrs.answerId).not.toBe(result[1].attrs.answerId);
	});

	test("parses showIf into a list on questions and answers, null without it", () => {
		const tokens = [
			{ type: "question_open", attrs: { id: "o", type: "select", showIf: "msk, kzn" } },
			{ type: "paragraph_open" },
			{ type: "text", content: "Офис" },
			{ type: "questionAnswer_open", attrs: { answerId: "a1", showIf: "msk" } },
			{ type: "paragraph_open" },
			{ type: "text", content: "Москва" },
			{ type: "questionAnswer_close" },
			{ type: "questionAnswer_open", attrs: { answerId: "a2" } },
			{ type: "paragraph_open" },
			{ type: "text", content: "Казань" },
			{ type: "questionAnswer_close" },
			{ type: "question_close" },
			{ type: "question_open", attrs: { id: "p", type: "one" } },
			{ type: "paragraph_open" },
			{ type: "text", content: "Без условия" },
			{ type: "question_close" },
		];
		const transformer = {} as never;

		const question = quizTokensTransformer({ token: tokens[0], tokens, id: 0, transformer });
		const withCondition = quizTokensTransformer({ token: tokens[3], tokens, id: 3, transformer });
		const withoutCondition = quizTokensTransformer({ token: tokens[7], tokens, id: 7, transformer });
		const plainQuestion = quizTokensTransformer({ token: tokens[12], tokens, id: 12, transformer });

		expect(question.attrs.showIf).toEqual(["msk", "kzn"]);
		expect(withCondition.attrs.showIf).toEqual(["msk"]);
		expect(withoutCondition.attrs.showIf).toBeNull();
		expect(plainQuestion.attrs.showIf).toBeNull();
	});

	test("number and slider settings become numbers, and correct becomes correctValue", () => {
		const tokens = [
			{
				type: "question_open",
				attrs: {
					id: "q",
					type: "slider",
					min: "1",
					max: "20",
					step: "0.5",
					unit: "ч",
					correct: "10",
					tolerance: "x",
				},
			},
			{ type: "paragraph_open" },
			{ type: "text", content: "Hours" },
			{ type: "questionAnswer_open", attrs: { answerId: "v" } },
			{ type: "questionAnswer_close" },
			{ type: "question_close" },
		];
		const transformer = {} as never;

		const question = quizTokensTransformer({ token: tokens[0], tokens, id: 0, transformer });
		const answer = quizTokensTransformer({ token: tokens[3], tokens, id: 3, transformer });

		expect(question.attrs).toMatchObject({
			min: 1,
			max: 20,
			step: 0.5,
			unit: "ч",
			correctValue: 10,
			tolerance: null,
		});
		expect(answer.attrs).toMatchObject({ type: "slider", title: "", correct: null });
	});

	test("matrix columns become a question attribute and leave no tokens behind", () => {
		const tokens = [
			{ type: "question_open", attrs: { id: "q", type: "matrix" } },
			{ type: "paragraph_open" },
			{ type: "inline", content: "Rate" },
			{ type: "paragraph_close" },
			{ type: "questionColumn_open", attrs: { columnId: "no" } },
			{ type: "paragraph_open" },
			{ type: "inline", content: "No" },
			{ type: "paragraph_close" },
			{ type: "questionColumn_close" },
			{ type: "questionAnswer_open", attrs: { answerId: "r1", correct: "no" } },
			{ type: "paragraph_open" },
			{ type: "inline", content: "Clear" },
			{ type: "paragraph_close" },
			{ type: "questionAnswer_close" },
			{ type: "question_close" },
		];
		const transformer = {} as never;
		const run = (id: number) => quizTokensTransformer({ token: tokens[id], tokens, id, transformer });

		expect(run(0).attrs.columns).toEqual([{ id: "no", title: "No" }]);
		expect([4, 5, 6, 7, 8].map(run)).toEqual([[], [], [], [], []]);
		expect(run(9).attrs).toMatchObject({ type: "matrix", correctColumn: "no", correct: null });
	});
});

describe("matrix columns through the token transformer", () => {
	const tag = (type: "tag_open" | "tag_close", name: string, attrs: Record<string, string> = {}) => ({
		type,
		meta: { tag: name, attributes: Object.entries(attrs).map(([name, value]) => ({ name, value })) },
	});
	const titled = (id: string, title: string) => [
		tag("tag_open", "questionColumn", { columnId: id }),
		{ type: "paragraph_open" },
		{ type: "inline", content: title, children: [{ type: "text", content: title }] },
		{ type: "paragraph_close" },
		tag("tag_close", "questionColumn"),
	];
	const empty = (id: string) => [
		tag("tag_open", "questionColumn", { columnId: id }),
		tag("tag_close", "questionColumn"),
	];
	const answer = (text: string) => [
		tag("tag_open", "questionAnswer"),
		{ type: "paragraph_open" },
		{ type: "inline", content: text, children: [{ type: "text", content: text }] },
		{ type: "paragraph_close" },
		tag("tag_close", "questionAnswer"),
	];
	const run = (columns: unknown[][]) => {
		const transformer = new Transformer({}, [], [quizTokensTransformer], undefined as never, getSchema());
		return transformer.transformToken([
			tag("tag_open", "question", { id: "q", type: "matrix" }),
			{ type: "paragraph_open" },
			{ type: "inline", content: "Matrix", children: [{ type: "text", content: "Matrix" }] },
			{ type: "paragraph_close" },
			...columns.flat(),
			...answer("row"),
			...answer(""),
			tag("tag_close", "question"),
		]);
	};

	test("columns with empty titles do not leak column tokens", () => {
		const result = run([titled("a", "A"), empty("b"), titled("c", "C"), empty("d")]);

		expect(result.filter((token) => token.type.startsWith("questionColumn"))).toEqual([]);
		expect(result.find((token) => token.type === "question_open").attrs.columns).toEqual([
			{ id: "a", title: "A" },
			{ id: "b", title: "" },
			{ id: "c", title: "C" },
			{ id: "d", title: "" },
		]);
	});

	test("only empty columns do not leak column tokens", () => {
		const result = run([empty("a"), empty("b")]);

		expect(result.filter((token) => token.type.startsWith("questionColumn"))).toEqual([]);
	});
});

describe("empty question and answer titles", () => {
	const parseQuestions = async (markdown: string) => {
		const tags = {
			question: question(),
			questionAnswer: questionAnswer(),
			questionColumn: questionColumn(),
		};
		const mdParser = new MdParser({ tags });
		const tokenizer = new Tokenizer({ linkify: false }, tags);
		const rawTokens = tokenizer.tokenize(mdParser.preParse(markdown));
		const schema = getSchema();
		const context = { questions: new Map<string, Question>() };
		const transformer = new Transformer(tags, [], [quizTokensTransformer], context as never, schema);
		const transformedTokens = transformer.transformToken(rawTokens);
		const parser = new ProsemirrorMarkdownParser(schema, undefined, getTokens(context as never));
		await parser.parse(transformedTokens);
		return context.questions;
	};

	test("number question without a title keeps empty string titles instead of undefined", async () => {
		const markdown = `<question id="xQ9bd" type="number">


  <questionAnswer answerId="38JzK">
  </questionAnswer>
</question>`;

		const questions = await parseQuestions(markdown);
		const parsed = questions.get("xQ9bd");

		expect(parsed?.title).toBe("");
		expect(parsed?.answers["38JzK"]?.title).toBe("");
		expect(Object.hasOwn(JSON.parse(JSON.stringify(parsed)), "title")).toBe(true);
	});

	test("choice question without a title does not steal the answer text and keeps empty answer titles as strings", async () => {
		const markdown = `<question id="q1" type="one">

  <questionAnswer answerId="a1" correct="true">
    Option 1
  </questionAnswer>
  <questionAnswer answerId="a2">
  </questionAnswer>
</question>`;

		const questions = await parseQuestions(markdown);
		const parsed = questions.get("q1");

		expect(parsed?.title).toBe("");
		expect(parsed?.answers.a1?.title).toBe("Option 1");
		expect(parsed?.answers.a2?.title).toBe("");
	});

	test("matrix question without a title does not steal column text", async () => {
		const markdown = `<question id="q3" type="matrix">
  <questionColumn columnId="c0">
  </questionColumn>
  <questionColumn columnId="c1">
    Col 1
  </questionColumn>
  <questionAnswer answerId="r1" correct="c1">
    Row 1
  </questionAnswer>
</question>`;

		const questions = await parseQuestions(markdown);
		const parsed = questions.get("q3");

		expect(parsed?.title).toBe("");
		expect(parsed?.columns).toEqual([
			{ id: "c0", title: "" },
			{ id: "c1", title: "Col 1" },
		]);
		expect(parsed?.answers.r1?.title).toBe("Row 1");
	});

	test("direct token transform handles empty paragraphs and does not read non-paragraph tokens as titles", () => {
		const tokens = [
			{ type: "question_open", attrs: { id: "q-empty-p", type: "one" } },
			{ type: "paragraph_open" },
			{ type: "paragraph_close" },
			{ type: "questionAnswer_open", attrs: { answerId: "a-empty-p" } },
			{ type: "paragraph_open" },
			{ type: "paragraph_close" },
			{ type: "questionAnswer_close" },
			{ type: "question_close" },
			{ type: "question_open", attrs: { id: "q-no-p", type: "one" } },
			{ type: "questionAnswer_open", attrs: { answerId: "a-text" } },
			{ type: "text", content: "Stolen if unchecked" },
			{ type: "questionAnswer_close" },
			{ type: "question_close" },
		];
		const transformer = {} as never;

		expect(quizTokensTransformer({ token: tokens[0], tokens, id: 0, transformer }).attrs.title).toBe("");
		expect(quizTokensTransformer({ token: tokens[3], tokens, id: 3, transformer }).attrs.title).toBe("");
		expect(quizTokensTransformer({ token: tokens[8], tokens, id: 8, transformer }).attrs.title).toBe("");
		expect(quizTokensTransformer({ token: tokens[9], tokens, id: 9, transformer }).attrs.title).toBe("");
	});
});
