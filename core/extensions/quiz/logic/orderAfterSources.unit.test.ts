import { orderAfterSources } from "./orderAfterSources";

const question = (id: string, answers: string[], showIf?: string[]) => ({
	id,
	showIf,
	answers: Object.fromEntries(answers.map((answerId) => [answerId, {}])),
});

const questions = {
	city: question("city", ["msk", "spb"]),
	office: question("office", ["o1"], ["msk"]),
	floor: question("floor", ["f1"], ["o1"]),
	age: question("age", ["a"]),
};

describe("orderAfterSources", () => {
	test("keeps an order where every condition comes after its source", () => {
		expect(orderAfterSources(["age", "city", "office", "floor"], questions)).toEqual([
			"age",
			"city",
			"office",
			"floor",
		]);
	});

	test("moves a dependent question right after its source, and a chain after the whole chain", () => {
		expect(orderAfterSources(["floor", "office", "age", "city"], questions)).toEqual([
			"age",
			"city",
			"office",
			"floor",
		]);
	});

	test("a condition on several questions waits for the last of them", () => {
		const both = { ...questions, mix: question("mix", ["x"], ["msk", "a"]) };
		expect(orderAfterSources(["mix", "city", "office", "age", "floor"], both)).toEqual([
			"city",
			"office",
			"age",
			"mix",
			"floor",
		]);
	});

	test("a condition on an unknown answer or on the question itself does not hold it back", () => {
		const odd = { lost: question("lost", ["l"], ["gone"]), self: question("self", ["s"], ["s"]) };
		expect(orderAfterSources(["lost", "self"], odd)).toEqual(["lost", "self"]);
	});
});
