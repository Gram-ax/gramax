import { type ConditionalQuestion, getUnansweredRequired, getVisibility, pruneSelected } from "./visibility";

const city: ConditionalQuestion = { id: "city", type: "one", answers: [{ id: "msk" }, { id: "kzn" }] };
const why: ConditionalQuestion = { id: "why", type: "text", showIf: ["kzn"], answers: [{ id: "why-a" }] };
const office: ConditionalQuestion = {
	id: "office",
	type: "select",
	required: true,
	answers: [
		{ id: "o1", showIf: ["msk"] },
		{ id: "o2", showIf: ["msk"] },
		{ id: "o3", showIf: ["spb"] },
	],
};

describe("getVisibility", () => {
	it("shows a question whose condition holds", () => {
		const v = getVisibility([city, why], { city: { kzn: true } });
		expect(v.questions.has("why")).toBe(true);
	});

	it("hides a question whose condition does not hold", () => {
		const v = getVisibility([city, why], { city: { msk: true } });
		expect(v.questions.has("why")).toBe(false);
	});

	it("treats several answer ids as OR", () => {
		const q = { ...why, showIf: ["msk", "kzn"] };
		expect(getVisibility([city, q], { city: { msk: true } }).questions.has("why")).toBe(true);
	});

	it("shows only the answers whose condition holds", () => {
		const v = getVisibility([city, office], { city: { msk: true } });
		expect([...v.answers].filter((id) => id.startsWith("o"))).toEqual(["o1", "o2"]);
	});

	it("blocks an options question while its parent is unanswered", () => {
		const v = getVisibility([city, office], {});
		expect(v.questions.has("office")).toBe(true);
		expect(v.blockedBy.get("office")).toBe("city");
	});

	it("hides an options question when the parent is answered but nothing matches", () => {
		const extra: ConditionalQuestion = { ...city, answers: [...city.answers, { id: "spb2" }] };
		const v = getVisibility([extra, office], { city: { spb2: true } });
		expect(v.questions.has("office")).toBe(false);
		expect(v.blockedBy.has("office")).toBe(false);
	});

	it("hides the whole chain when the root is not chosen", () => {
		const b: ConditionalQuestion = { id: "b", type: "one", showIf: ["kzn"], answers: [{ id: "b1" }] };
		const c: ConditionalQuestion = { id: "c", type: "text", showIf: ["b1"], answers: [{ id: "c1" }] };
		const v = getVisibility([city, b, c], { city: { msk: true }, b: { b1: true } });
		expect(v.questions.has("b")).toBe(false);
		expect(v.questions.has("c")).toBe(false);
	});

	it("treats a reference to an unknown answer as broken", () => {
		const q = { ...why, showIf: ["deleted"] };
		expect(getVisibility([city, q], {}).questions.has("why")).toBe(false);
	});

	it("treats a condition with any unknown answer as broken as a whole", () => {
		const q = { ...why, showIf: ["msk", "deleted"] };
		expect(getVisibility([city, q], { city: { msk: true } }).questions.has("why")).toBe(false);
	});

	it("hides an options question whose only options have broken conditions", () => {
		const broken: ConditionalQuestion = { ...office, answers: [{ id: "o1", showIf: ["msk", "deleted"] }] };
		const v = getVisibility([city, broken], {});
		expect(v.questions.has("office")).toBe(false);
	});

	it("treats a reference to a question below as broken", () => {
		const q = { ...why, showIf: ["msk"] };
		expect(getVisibility([q, city], { city: { msk: true } }).questions.has("why")).toBe(false);
	});

	it("ignores a selection on a hidden answer", () => {
		const v = getVisibility([city, office, { ...why, showIf: ["o3"] }], {
			city: { msk: true },
			office: { o3: true },
		});
		expect(v.questions.has("why")).toBe(false);
	});

	it("blocks a nested question by its blocked parent", () => {
		const desk: ConditionalQuestion = {
			id: "desk",
			type: "one",
			answers: [
				{ id: "d1", showIf: ["o1"] },
				{ id: "d2", showIf: ["o2"] },
			],
		};
		const v = getVisibility([city, office, desk], {});
		expect(v.blockedBy.get("office")).toBe("city");
		expect(v.blockedBy.get("desk")).toBe("office");
	});

	it("treats several answers of different questions as OR", () => {
		const other: ConditionalQuestion = { id: "other", type: "many", answers: [{ id: "x1" }, { id: "x2" }] };
		const q = { ...why, showIf: ["kzn", "x2"] };
		expect(getVisibility([city, other, q], { other: { x2: true } }).questions.has("why")).toBe(true);
		expect(getVisibility([city, other, q], { city: { kzn: true } }).questions.has("why")).toBe(true);
		expect(getVisibility([city, other, q], { city: { msk: true }, other: { x1: true } }).questions.has("why")).toBe(
			false,
		);
	});

	it("treats a reference to an answer of a non-option question as broken", () => {
		const text: ConditionalQuestion = { id: "text", type: "text", answers: [{ id: "text-a" }] };
		const q = { ...why, showIf: ["text-a"] };
		expect(getVisibility([text, q], { text: { "text-a": "hello" } }).questions.has("why")).toBe(false);
	});

	it("ignores empty values", () => {
		expect(getVisibility([city, why], { city: { kzn: false } }).questions.has("why")).toBe(false);
	});
});

describe("pruneSelected", () => {
	it("drops hidden questions, blocked questions and hidden answers", () => {
		const questions = [city, office, why];
		const selected = { city: { msk: true }, office: { o1: true, o3: true }, why: { "why-a": "x" } };
		const v = getVisibility(questions, selected);
		expect(pruneSelected(questions, selected, v)).toEqual({ city: { msk: true }, office: { o1: true } });
	});

	it("drops a visible answer filed under another question", () => {
		const selected = { city: { msk: true, o1: true } };
		const v = getVisibility([city, office], selected);
		expect(pruneSelected([city, office], selected, v)).toEqual({ city: { msk: true } });
	});
});

describe("getUnansweredRequired", () => {
	it("skips hidden and blocked required questions", () => {
		const required = { ...why, required: true };
		const v = getVisibility([city, office, required], {});
		expect(getUnansweredRequired([city, office, required], {}, v)).toEqual([]);
	});

	it("reports a visible empty required question", () => {
		const v = getVisibility([city, office], { city: { msk: true } });
		expect(getUnansweredRequired([city, office], { city: { msk: true } }, v)).toEqual(["office"]);
	});

	it("ignores answer showIf on a non-option question", () => {
		const text: ConditionalQuestion = {
			id: "note",
			type: "text",
			required: true,
			answers: [{ id: "note-a", showIf: ["kzn"] }],
		};
		const selected = { city: { msk: true }, note: { "note-a": "typed" } };
		const v = getVisibility([city, text], selected);
		expect(getUnansweredRequired([city, text], selected, v)).toEqual([]);
		expect(pruneSelected([city, text], selected, v)).toEqual(selected);
	});

	it("does not count a selection on a hidden answer", () => {
		const selected = { city: { msk: true }, office: { o3: true } };
		const v = getVisibility([city, office], selected);
		expect(getUnansweredRequired([city, office], selected, v)).toEqual(["office"]);
	});
});

describe("getUnansweredRequired for matrix and text fields", () => {
	test("a required matrix needs every row", () => {
		const matrix: ConditionalQuestion = {
			id: "grid",
			type: "matrix",
			required: true,
			answers: [{ id: "r1" }, { id: "r2" }],
		};
		const v = getVisibility([matrix], {});
		expect(getUnansweredRequired([matrix], { grid: { r1: "yes" } }, v)).toEqual(["grid"]);
		expect(getUnansweredRequired([matrix], { grid: { r1: "yes", r2: "no" } }, v)).toEqual([]);
	});

	test("a required text question needs its required fields, not the optional ones", () => {
		const contacts: ConditionalQuestion = {
			id: "contacts",
			type: "text",
			required: true,
			answers: [{ id: "name" }, { id: "flat", required: false }],
		};
		const v = getVisibility([contacts], {});
		expect(getUnansweredRequired([contacts], { contacts: { flat: "5" } }, v)).toEqual(["contacts"]);
		expect(getUnansweredRequired([contacts], { contacts: { name: "Иван" } }, v)).toEqual([]);
	});
});

describe("conditions on ranking options and matrix rows", () => {
	const city: ConditionalQuestion = { id: "city", type: "one", answers: [{ id: "msk" }, { id: "spb" }] };
	const rank: ConditionalQuestion = {
		id: "rank",
		type: "ranking",
		answers: [{ id: "metro", showIf: ["msk"] }, { id: "bus" }],
	};
	const grid: ConditionalQuestion = {
		id: "grid",
		type: "matrix",
		required: true,
		answers: [{ id: "row-metro", showIf: ["msk"] }, { id: "row-bus" }],
	};

	test("an option or a row with an unmet condition is hidden", () => {
		const v = getVisibility([city, rank, grid], { city: { spb: true } });
		expect(v.answers.has("metro")).toBe(false);
		expect(v.answers.has("bus")).toBe(true);
		expect(v.answers.has("row-metro")).toBe(false);
	});

	test("a hidden row is not required", () => {
		const selected = { city: { spb: true }, grid: { "row-bus": "yes" } };
		const v = getVisibility([city, rank, grid], selected);
		expect(getUnansweredRequired([city, rank, grid], selected, v)).toEqual([]);
	});

	test("ranking and matrix answers are not condition sources", () => {
		const later: ConditionalQuestion = { id: "later", type: "text", showIf: ["bus"], answers: [{ id: "t" }] };
		const v = getVisibility([rank, later], { rank: { bus: 1 } });
		expect(v.questions.has("later")).toBe(false);
	});
});
