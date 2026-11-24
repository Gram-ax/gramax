import { WRAP_WIDTH } from "../../kit/tokens";
import NATIVE_DIAGRAMS from "../native/nativeDiagrams";
import readNativeDiagram from "../native/readNativeDiagram";
import withMermaid from "../withMermaid";
import SAVE_FLOW from "./fixtures/saveFlow";
import type { SequenceModel } from "./getSequenceModel";
import layoutSequence, { type SequenceLayout } from "./layoutSequence";

jest.unmock("mermaid");

URL.canParse ??= (url: string) => {
	try {
		return !!new URL(url);
	} catch {
		return false;
	}
};

globalThis.CSS ??= { supports: (_property: string, value: string) => /^(rgb|hsl|#)/.test(value) } as never;

const CHAR_WIDTH = 7;
const measure = (text: string) => text.length * CHAR_WIDTH;

const modelOf = async (text: string) =>
	(await withMermaid((mermaid) => readNativeDiagram(mermaid, text, NATIVE_DIAGRAMS))).model as SequenceModel;

const layoutOf = async (body: string) => layoutSequence(await modelOf(`sequenceDiagram\n${body}`), measure);

const centerOf = (layout: SequenceLayout, id: string) => layout.cards.find((card) => card.id === id).x;

// Everything drawn, shifted the way the SVG shifts it, lies inside the SVG.
const expectInside = (layout: SequenceLayout) => {
	const xs = [
		...layout.cards.flatMap((card) => [card.x - card.width / 2, card.x + card.width / 2]),
		...layout.notes.flatMap((note) => [note.x, note.x + note.width]),
		...layout.frames.flatMap((frame) => [frame.x, frame.x + frame.width]),
		...layout.messages.flatMap((message) => [message.x1, message.x2, message.loopX ?? message.x1]),
	].map((x) => x + layout.shiftX);
	expect(Math.min(...xs)).toBeGreaterThanOrEqual(0);
	expect(Math.min(...layout.cards.map((card) => card.y), ...layout.boxes.map((box) => box.y))).toBeGreaterThan(0);
	expect(Math.max(...xs)).toBeLessThanOrEqual(layout.width);
	expect(JSON.stringify(layout)).not.toMatch(/NaN|null/);
};

describe("Sequence layout", () => {
	test("keeps neighbours 150 px apart and widens a span to the label written across it", async () => {
		const short = await layoutOf("A->>B: x\nB->>C: y");
		expect(centerOf(short, "B") - centerOf(short, "A")).toBe(150);

		const label = "x".repeat(30);
		const wide = await layoutOf(`A->>B: ${label}\nB->>C: y`);
		expect(centerOf(wide, "B") - centerOf(wide, "A")).toBeGreaterThanOrEqual(measure(label) + 36);
	});

	test("shares what a long span lacks between its gaps", async () => {
		const layout = await layoutOf(`participant A\nparticipant B\nparticipant C\nA->>C: ${"x".repeat(60)}`);
		const first = centerOf(layout, "B") - centerOf(layout, "A");
		const second = centerOf(layout, "C") - centerOf(layout, "B");
		expect(first).toBeCloseTo(second);
		expect(first + second).toBeGreaterThanOrEqual(measure("x".repeat(60)) + 36);
	});

	test("wraps a label longer than 240 px and breaks it at <br>", async () => {
		const words = Array.from({ length: 8 }, () => "слово").join(" ");
		const layout = await layoutOf(`A->>B: ${words}\nA->>B: one<br/>two`);
		expect(layout.messages[0].lines.length).toBe(2);
		expect(Math.max(...layout.messages[0].lines.map(measure))).toBeLessThanOrEqual(WRAP_WIDTH.label);
		expect(layout.messages[1].lines).toEqual(["one", "two"]);
	});

	test("draws a nested block inside the outer one", async () => {
		const layout = await layoutOf("loop outer\n  opt inner\n    A->>B: x\n  end\nend");
		const [inner, outer] = layout.frames;
		expect([inner.keyword, outer.keyword]).toEqual(["opt", "loop"]);
		expect(inner.x).toBeGreaterThan(outer.x);
		expect(inner.x + inner.width).toBeLessThan(outer.x + outer.width);
		expect(inner.y).toBeGreaterThan(outer.y);
		expect(inner.y + inner.height).toBeLessThan(outer.y + outer.height);
	});

	test("fills a highlighted area edge to edge with the frame it holds", async () => {
		const layout = await layoutOf("rect rgb(80, 160, 255)\n  loop each\n    A->>B: x\n  end\nend");
		const [rect] = layout.rects;
		const [frame] = layout.frames;
		expect([rect.x, rect.y, rect.width, rect.height]).toEqual([frame.x, frame.y, frame.width, frame.height]);
	});

	test("tones a highlighted area and a box by their colour, and leaves a grey one plain", async () => {
		const layout = await layoutOf(
			"box rgb(255, 120, 120) Server\n  participant A\nend\nparticipant B\nrect rgb(80, 160, 255)\n  A->>B: x\nend\nrect rgb(240, 240, 240)\n  A->>B: y\nend",
		);
		expect(layout.boxes.map((box) => box.tone)).toEqual(["red"]);
		expect(layout.rects.map((rect) => rect.tone)).toEqual(["blue", undefined]);
	});

	test("ends a destroyed actor's lifeline at the message that destroys it", async () => {
		const layout = await layoutOf("participant A\nparticipant B\nA->>B: hi\ndestroy B\nA-xB: bye\nA->>A: later");
		const [a, b] = layout.lifelines;
		const bye = layout.messages.find((message) => message.lines[0] === "bye");
		expect(b).toMatchObject({ destroyed: true, y2: bye.y });
		expect(a.destroyed).toBe(false);
		expect(a.y2).toBeGreaterThan(bye.y);
	});

	test("pads a highlighted area around the messages it holds", async () => {
		const layout = await layoutOf("rect rgb(80, 160, 255)\n  A->>B: x\nend");
		const [rect] = layout.rects;
		const [message] = layout.messages;
		expect(rect.y).toBeLessThan(message.label.y);
		expect(rect.y + rect.height).toBeGreaterThan(message.y);
		expect(rect.x).toBeLessThan(Math.min(message.x1, message.x2));
	});

	test("keeps a side note of the first actor and a loop of the last inside the SVG", async () => {
		expectInside(await layoutOf(`Note left of A: ${"x".repeat(40)}\nA->>B: x\nB->>B: ${"y".repeat(40)}`));
	});

	test("keeps in a frame and an area the actors and the messages they hold, nested ones in each", async () => {
		const layout = await layoutOf(
			"A->>B: x\nloop L\nrect rgb(80, 160, 255)\nB->>C: y\nNote over C: n\nend\nC->>A: z\nend",
		);

		expect(layout.frames.map((frame) => frame.holds)).toEqual([{ actors: ["B", "C", "A"], steps: [1, 2] }]);
		expect(layout.rects.map((rect) => rect.holds)).toEqual([{ actors: ["B", "C"], steps: [1] }]);
	});

	test("points a note at the participant it is about: a side note at its lifeline, a note over it at the left", async () => {
		const layout = await layoutOf("A->>B: x\nNote right of A: r\nNote left of B: l\nNote over A,B: o");

		expect(layout.notes.map((note) => note.about)).toEqual(["left", "right", "left"]);
	});

	test("starts an activation where the flow stands and ends an open one at the bottom", async () => {
		const layout = await layoutOf("activate A\nA->>B: x\nNote over B: n\nactivate B\nB->>A: y");
		const bottom = Math.max(...layout.lifelines.map((line) => line.y2));
		const at = (id: string) => layout.activations.find((bar) => Math.abs(bar.x + 5 - centerOf(layout, id)) < 1);
		const [a, b] = [at("A"), at("B")];
		expect(a.y).toBe(layout.lifelines[0].y1);
		expect(b.y).toBe(layout.notes[0].y + layout.notes[0].height);
		expect(a.y + a.height).toBe(bottom);
	});

	test("draws a nested activation over the one it is nested in", async () => {
		const layout = await layoutOf("A->>+B: x\nA->>+B: y\nB-->>-A: z\nB-->>-A: w");
		const [outer, nested] = layout.activations;
		expect(nested.y).toBeGreaterThan(outer.y);
		expect(nested.y + nested.height).toBeLessThan(outer.y + outer.height);
		expect(nested.x).toBeGreaterThan(outer.x);
	});

	test("draws an empty diagram and an empty box without NaN", async () => {
		expectInside(await layoutOf("participant A"));
		const layout = await layoutOf("box Empty\nend\nA->>B: x");
		expect(layout.boxes).toEqual([]);
		expectInside(layout);
	});

	test.each([
		[11, "", true],
		[10, "", false],
		[11, '%%{init: {"sequence": {"mirrorActors": false}}}%%\n', false],
	])("repeats the actors below %i messages: %s", async (count, init, mirrored) => {
		const body = Array.from({ length: count }, (_, i) => `A->>B: m${i}`).join("\n");
		const layout = layoutSequence(await modelOf(`${init}sequenceDiagram\n${body}`), measure);
		expect(layout.cards.length).toBe(mirrored ? 4 : 2);
	});

	test("lays out the save flow inside its SVG", async () => {
		const layout = layoutSequence(await modelOf(SAVE_FLOW), measure);
		expect(layout.messages.length).toBe(9);
		expect(layout.frames.map((frame) => [frame.keyword, frame.branches.length])).toEqual([
			["alt", 1],
			["loop", 0],
		]);
		expectInside(layout);
	});
});
