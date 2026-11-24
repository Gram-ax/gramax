import { DIAGRAM_CSS_VARS } from "./cssVars";
import { DIAGRAM_CLASS, KIT_STYLE, kitOverrides } from "./style";
import { DIAGRAM_FONT_FAMILY, MUTED_TEXT, NODE, TONES } from "./tokens";

const body = (selector: string) =>
	KIT_STYLE.split("\n").find((rule) => rule.startsWith(`.${DIAGRAM_CLASS} ${selector}{`));

describe("Diagram kit style", () => {
	test("puts every rule under the diagram root, so that it outweighs an engine's own text rule", () => {
		const selectors = KIT_STYLE.split("\n").flatMap((rule) => rule.slice(0, rule.indexOf("{")).split(","));

		expect(selectors.every((selector) => selector.startsWith(`.${DIAGRAM_CLASS} `))).toBe(true);
	});

	test("has a rule for every tone of the theme", () => {
		for (const tone of Object.keys(TONES)) expect(KIT_STYLE).toContain(`.gx-tone-${tone}{`);
	});

	test("draws an edge's line and heads in solid ink and fades the edge as a whole", () => {
		for (const part of [".gx-edge", ".gx-edge-head", ".gx-edge-head-filled"])
			expect(body(part)).not.toContain("/ 0.5");
		expect(body(".gx-edge-group")).toContain("opacity:0.5");
		expect(body(".gx-edge-group.gx-edge-strong")).toContain("opacity:0.85");
	});

	test("outlines a card, a question, a group, a frame and a keyword in one tone, lighter than a line", () => {
		for (const part of [".gx-card", ".gx-group", ".gx-frame", ".gx-label-keyword"])
			expect(body(part)).toContain(`stroke:${NODE.border};`);
		expect(KIT_STYLE).not.toContain("gx-card-question");
		expect(NODE.border).toBe("hsl(var(--primary-fg, 240 6% 10%) / 0.3)");
	});

	test("writes every text in ink, but a keyword and a scale, the diagram's own words", () => {
		const fills = KIT_STYLE.split("\n")
			.filter((rule) => /^\.gx-diagram \.gx-(title|text-[\w-]+)\{/.test(rule))
			.map((rule) => [rule.slice(rule.indexOf(" ") + 1, rule.indexOf("{")), /fill:([^;}]+)/.exec(rule)[1]]);

		expect(Object.fromEntries(fills)).toEqual({
			".gx-title": NODE.text,
			".gx-text-node": NODE.text,
			".gx-text-label": NODE.text,
			".gx-text-group": NODE.text,
			".gx-text-keyword": MUTED_TEXT,
			".gx-text-scale": MUTED_TEXT,
			".gx-text-danger": expect.any(String),
		});
	});

	test("fills a pressable card on hover as the pressable surfaces of Gramax", () => {
		expect(KIT_STYLE).toContain(
			`.${DIAGRAM_CLASS} .gx-pressable:hover .gx-card{fill:hsl(var(--secondary-bg-hover, 240 5% 93%))}`,
		);
	});

	test("leaves a text on its own baseline: TEXT_DY centres it, the same in every engine", () => {
		expect(KIT_STYLE).not.toContain("dominant-baseline");
	});

	test("keeps a toned filled head as small as an untoned one, with no outline", () => {
		for (const tone of Object.keys(TONES))
			expect(KIT_STYLE).toMatch(new RegExp(`\\.gx-edge-head-filled\\.gx-edge-tone-${tone}\\{[^}]*stroke:none`));
	});

	test("finds the kit's classes an engine sets again, and only them", () => {
		expect(kitOverrides(".gx-flowchart .gx-card{fill:red}.gx-edge-head{stroke:blue}")).toEqual([
			".gx-card",
			".gx-edge-head",
		]);
		expect(kitOverrides(".gx-flowchart .gx-cardinal{fill:red}.gx-edge-label{fill:blue}")).toEqual([]);
	});
});

describe("Diagram kit CSS variables", () => {
	test("give HTML diagrams the values of the SVG ones, a number in pixels", () => {
		expect(DIAGRAM_CSS_VARS).toMatchObject({
			"--gx-diagram-node-radius": "8px",
			"--gx-diagram-label-padding-x": "9px",
			"--gx-diagram-label-radius": "10px",
			"--gx-diagram-edge-line": "hsl(var(--primary-fg, 240 6% 10%) / 0.5)",
			"--gx-diagram-node-fill": "hsl(var(--secondary-bg, 0 0% 100%))",
		});
	});

	test("give HTML diagrams the kit's font, its title and the room of an arrowhead", () => {
		expect(DIAGRAM_CSS_VARS).toMatchObject({
			"--gx-diagram-font-family": DIAGRAM_FONT_FAMILY,
			"--gx-diagram-text-title-size": "14px",
			"--gx-diagram-text-title-weight": "600",
			"--gx-diagram-head-length": "5px",
			"--gx-diagram-head-width": "9px",
		});
	});

	test("give HTML diagrams the paddings of a card, a question and a note", () => {
		expect(DIAGRAM_CSS_VARS).toMatchObject({
			"--gx-diagram-node-padding-x": "12px",
			"--gx-diagram-node-padding-y": "7px",
			"--gx-diagram-question-padding-x": "12px",
			"--gx-diagram-question-padding-y": "5px",
			"--gx-diagram-note-padding-x": "10px",
			"--gx-diagram-note-padding-y": "7px",
		});
	});

	test("give HTML diagrams the kit's text: size and line height in pixels, a bare weight", () => {
		expect(DIAGRAM_CSS_VARS).toMatchObject({
			"--gx-diagram-text-node-size": "14px",
			"--gx-diagram-text-node-line-height": "20px",
			"--gx-diagram-text-label-size": "12px",
			"--gx-diagram-text-label-weight": "400",
			"--gx-diagram-text-group-weight": "600",
		});
	});
});
