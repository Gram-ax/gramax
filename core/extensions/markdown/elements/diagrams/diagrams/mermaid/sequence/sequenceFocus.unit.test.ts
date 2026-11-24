import { type FocusPart, litParts } from "./sequenceFocus";

const PARTS: FocusPart[] = [
	{ actor: "A", card: true },
	{ actor: "B", card: true },
	{ actor: "C", card: true },
	{ actor: "A" },
	{ actor: "B" },
	{ actor: "C" },
	{ from: "A", to: "B" },
	{ from: "B", to: "C" },
	{ actors: ["A", "C"] },
	{ actor: "B" },
];
const [cardA, cardB, cardC, lifeA, lifeB, lifeC, ab, bc, noteAC, activationB] = PARTS.map((_, index) => index);

const lit = (target: Parameters<typeof litParts>[1]) =>
	litParts(PARTS, target).flatMap((on, index) => (on ? [index] : []));

describe("Sequence focus", () => {
	test("an actor keeps its own parts, its messages, its notes and the cards of those it talks with", () => {
		expect(lit({ actor: "A" })).toEqual([cardA, cardB, lifeA, ab, noteAC]);
	});

	test("an actor in the middle keeps both its exchanges", () => {
		expect(lit({ actor: "B" })).toEqual([cardA, cardB, cardC, lifeB, ab, bc, activationB]);
	});

	test("a note over two actors stays bright for either of them", () => {
		expect(lit({ actor: "C" })).toContain(noteAC);
		expect(lit({ actor: "A" })).toContain(noteAC);
	});

	test("a message keeps itself and both its ends", () => {
		expect(lit({ message: bc })).toEqual([cardB, cardC, lifeB, lifeC, bc, activationB]);
	});
});

describe("Sequence focus on frames", () => {
	const FRAMED: FocusPart[] = [
		{ from: "A", to: "B", step: 0 },
		{ from: "B", to: "C", step: 1 },
		{ actors: ["A", "B"], steps: [0] },
		{ actors: ["B", "C"], steps: [1] },
		{ actors: ["A", "B", "C"], steps: [0, 1] },
	];
	const [messageAB, messageBC, frameAB, frameBC, outer] = FRAMED.map((_, index) => index);
	const litFramed = (target: Parameters<typeof litParts>[1]) =>
		litParts(FRAMED, target).flatMap((on, index) => (on ? [index] : []));

	test("a frame stays bright for an actor only while something of the actor's is in it", () => {
		expect(litFramed({ actor: "A" })).toEqual([messageAB, frameAB, outer]);
	});

	test("a frame stays bright for a message only while it holds the message", () => {
		expect(litFramed({ message: messageBC })).toEqual([messageBC, frameBC, outer]);
	});
});
