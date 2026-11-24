import NATIVE_DIAGRAMS from "../native/nativeDiagrams";
import readNativeDiagram from "../native/readNativeDiagram";
import withMermaid from "../withMermaid";
import SAVE_FLOW from "./fixtures/saveFlow";
import type { SequenceModel } from "./getSequenceModel";
import renderSequenceSvg from "./renderSequenceSvg";

// app/test/__mocks__/mermaid.js stands in for mermaid everywhere else; the model needs the real parser.
jest.unmock("mermaid");

// jsdom has no URL.canParse, Option or CSS.supports, which mermaid's box colours use.
URL.canParse ??= (url: string) => {
	try {
		return !!new URL(url);
	} catch {
		return false;
	}
};
globalThis.CSS ??= { supports: (_property: string, value: string) => /^(rgb|hsl|#|red$)/.test(value) } as never;

const modelOf = async (text: string) =>
	((await withMermaid((mermaid) => readNativeDiagram(mermaid, text, NATIVE_DIAGRAMS)))?.model ??
		null) as SequenceModel | null;

const sequence = (body: string) => `sequenceDiagram\n    ${body.split("\n").join("\n    ")}`;

const messages = (model: SequenceModel) => model.rows.filter((row) => row.kind === "message");

describe("Sequence model from mermaid", () => {
	test("reads the save flow", async () => {
		const model = await modelOf(SAVE_FLOW);

		expect(model.actors.map((actor) => [actor.id, actor.name, actor.kind, actor.box])).toEqual([
			["U", "Автор", "actor", undefined],
			["E", "Редактор", "participant", undefined],
			["S", "Бэкенд", "participant", 0],
			["G", "GitLab", "participant", 0],
		]);
		expect(model.boxes).toEqual([{ name: "Сервер Gramax", color: undefined }]);
		expect(messages(model).map((row) => row.number)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9]);
		expect(model.rows.filter((row) => row.kind === "note")).toEqual([
			{ kind: "note", actors: ["E", "S"], placement: "over", text: "При обрыве связи редактор повторяет запрос" },
		]);
		expect(
			model.rows.filter((row) => row.kind === "blockStart").map((row) => row.kind === "blockStart" && row.block),
		).toEqual(["alt", "loop"]);
		expect(model.mirrorActors).toBe(true);
	});

	test("draws the save flow as a Gramax SVG", async () => {
		const svg = renderSequenceSvg(await modelOf(SAVE_FLOW), "test");

		expect(svg).toMatch(/^<svg\b[^>]*\sdata-gx-diagram="sequence"/);
		expect(svg).toContain("data-gx-scroll");
		expect(svg).not.toContain("NaN");
		expect(svg).toContain("data-seq-part");
		expect(svg.replace(/<style>[\s\S]*?<\/style>/, "")).not.toMatch(/data-seq-(focus|lit)/);

		for (const text of ["Автор", "Редактор", "Бэкенд", "GitLab", "Сервер Gramax", "alt", "else", "loop"])
			expect(svg).toContain(`<tspan>${text}</tspan>`);
		expect(svg).toContain("<tspan>При обрыве связи");
		for (let step = 1; step <= 9; step++) expect(svg).toMatch(new RegExp(`sequence-number"[^>]*>${step}</text>`));
	});

	test("draws a database participant as a database", async () => {
		const model = await modelOf(sequence('participant База@{ "type": "database" }\nA->>База: SELECT'));
		expect(model.actors.find((actor) => actor.id === "База")).toMatchObject({ kind: "database", name: "База" });
	});

	test.each([
		["a queue participant", sequence('participant Q@{ "type": "queue" }\nQ->>Q: x')],
		["an actor link", sequence("participant A\nA->>A: x\nlink A: Docs @ https://example.com")],
		["a formula", sequence("A->>B: $$x^2$$")],
		["an overlapping par", sequence("par_over A\n    A->>B: x\nend")],
	])("leaves %s to mermaid", async (_, text) => {
		expect(await modelOf(text)).toBeNull();
	});
});
