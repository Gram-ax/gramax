// biome-ignore-all lint/style/useNamingConvention: Markdoc tag protocol field
import { shuffleQuizContent } from "./shuffleQuizContent";

type TestNode =
	| string
	| { type?: string; $$mdtype?: string; name?: string; attrs?: Record<string, unknown>; content?: TestNode[] };
type TestTree = { children: TestNode[] };

const answer = (answerId: string, showIf?: string[]): TestNode => ({
	type: "questionAnswer",
	attrs: { answerId, showIf },
});
const question = (id: string, answers: TestNode[], attrs: Record<string, unknown> = {}): TestNode => ({
	type: "question",
	attrs: { id, ...attrs },
	content: [{ $$mdtype: "Tag", name: "p", content: [id] }, ...answers],
});
const article = (...children: TestNode[]): TestTree => ({ children });

const contentOf = (node: TestNode) => (typeof node === "string" ? [] : (node.content ?? []));
const ids = (tree: TestTree) => tree.children.map((node) => (typeof node === "string" ? node : String(node.attrs?.id)));
const answerIds = (node: TestNode) =>
	contentOf(node).flatMap((child) =>
		typeof child !== "string" && child.attrs?.answerId ? [String(child.attrs.answerId)] : [],
	);

const reverse = () => {
	let calls = 0;
	return () => (calls++ % 2 ? 0 : 0.999);
};

describe("shuffleQuizContent", () => {
	test("shuffles the options of a question marked to shuffle and leaves the others in place", () => {
		const tree = article(
			question("q1", [answer("a"), answer("b"), answer("c")], { shuffle: true }),
			question("q2", [answer("x"), answer("y")]),
		);
		const random = jest.fn(() => 0);
		const result = shuffleQuizContent(tree, false, random);
		expect(answerIds(result.children[0])).toEqual(["b", "c", "a"]);
		expect(contentOf(result.children[0])[0]).toBe(contentOf(tree.children[0])[0]);
		expect(result.children[1]).toBe(tree.children[1]);
	});

	test("a ranking with the correct order in the article is always shuffled", () => {
		const tree = article(question("rank", [answer("a"), answer("b")], { type: "ranking", correctOrder: true }));
		expect(answerIds(shuffleQuizContent(tree, false, () => 0).children[0])).toEqual(["b", "a"]);
	});

	test("moves the questions between their slots and keeps the text between them", () => {
		const tree = article(question("q1", []), "text", question("q2", []), question("q3", []));
		expect(ids(shuffleQuizContent(tree, true, () => 0))).toEqual(["q2", "text", "q3", "q1"]);
	});

	test("a question shown on a condition, on itself or on an option, stays after its source", () => {
		const tree = article(
			question("city", [answer("msk")]),
			question("office", [answer("o1")], { showIf: ["msk"] }),
			question("floor", [answer("f1", ["o1"])]),
		);
		for (const random of [() => 0, () => 0.999, reverse()]) {
			const order = ids(shuffleQuizContent(tree, true, random));
			expect(order.indexOf("city")).toBeLessThan(order.indexOf("office"));
			expect(order.indexOf("office")).toBeLessThan(order.indexOf("floor"));
		}
	});

	test("without the setting the questions keep the article order", () => {
		const tree = article(question("q1", []), question("q2", []));
		expect(shuffleQuizContent(tree, false, () => 0)).toEqual(tree);
	});

	test("a pinned question keeps its place and the others shuffle only between pinned ones", () => {
		const tree = article(
			question("intro", [], { pinned: true }),
			question("q1", []),
			question("q2", []),
			question("middle", [], { pinned: true }),
			question("q3", []),
			question("q4", []),
		);
		const order = ids(shuffleQuizContent(tree, true, () => 0));
		expect(order).toEqual(["intro", "q2", "q1", "middle", "q4", "q3"]);
	});
});
