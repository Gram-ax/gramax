import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { DIAGRAM_CSS_VARS } from "../kit/cssVars";

const CSS = readFileSync(resolve(__dirname, "../../../../../../styles/salt.css"), "utf8");
/** The flow section of salt.css: from its heading comment to the end of the file. */
const FLOW = CSS.slice(CSS.indexOf("flow: the screens of a PlantUML diagram"));

const declarations = (css: string) =>
	Array.from(css.replace(/\/\*[\s\S]*?\*\//g, "").matchAll(/([\w-]+)\s*:\s*([^;{}]+);/g), ([, name, value]) => ({
		name,
		value: value.trim(),
	}));

/** What a value says besides the kit: every `var()` of the kit and the flow's own aliases of it taken out. */
const ownWords = (value: string) =>
	value
		.replace(/var\(--(gx-diagram-[\w-]+|salt-flow-(line|w|arc))\)/g, "")
		.split(/\s+/)
		.filter(Boolean);

// Properties of a shape: a colour, a radius, a line's thickness, a font, the padding inside a card. The column's
// layout -- gaps, heights, the room a screen keeps round its card -- is Salt's own.
const SHAPE =
	/^(color|background(-color)?|fill|stroke|stroke-width|font-(family|size|weight)|line-height|border(-(top|right|bottom|left))?(-(width|color))?|border(-(top|bottom)-(left|right))?-radius)$/;
/** The cards of a flow: their padding is the kit's too. */
const CARDS = [".salt-flow-step", ".salt-flow-question", ".salt-flow-note", ".salt-flow-label"];
const KEYWORDS = new Set(["none", "transparent", "solid", "0"]);

describe("A flow is drawn in the diagram kit's values", () => {
	test("every colour, radius, line and font of the flow comes from --gx-diagram-*", () => {
		const own = declarations(FLOW)
			.filter(({ name }) => SHAPE.test(name))
			.filter(({ name, value }) => !(name === "border-radius" && value === "999px"))
			.flatMap(({ name, value }) =>
				ownWords(value)
					.filter((word) => !KEYWORDS.has(word))
					.map((word) => `${name}: ${word}`),
			);
		expect(own).toEqual([]);
	});

	test("a step, a question, a note and a label are padded as the kit's cards", () => {
		const own = CARDS.flatMap((selector) => {
			const body = new RegExp(`^${selector.replace(".", "\\.")} \\{([^}]*)\\}`, "m").exec(FLOW)?.[1] ?? "";
			const padding = declarations(body).find(({ name }) => name === "padding")?.value;
			return padding && !ownWords(padding).length ? [] : [`${selector}: ${padding}`];
		});
		expect(own).toEqual([]);
	});

	test("the flow's line, its thickness and its corners are the kit's edge", () => {
		const alias = (name: string) => declarations(FLOW).find((declaration) => declaration.name === name)?.value;
		expect(alias("--salt-flow-line")).toBe("var(--gx-diagram-edge-line)");
		expect(alias("--salt-flow-w")).toBe("var(--gx-diagram-edge-width)");
		expect(alias("--salt-flow-arc")).toBe("var(--gx-diagram-edge-arc)");
	});

	test("the room an arrowhead takes is the kit's head", () => {
		const alias = (name: string) => declarations(FLOW).find((declaration) => declaration.name === name)?.value;
		expect(alias("--salt-flow-head")).toBe("var(--gx-diagram-head-length)");
		expect(FLOW).toMatch(/^\.salt-flow-head \{[^}]*width: var\(--gx-diagram-head-width\);/m);
	});

	test("a step wraps its text where a card does, a label, a note and a question where a label does", () => {
		const rule = (selector: string) =>
			declarations(new RegExp(`^${selector.replace(".", "\\.")} \\{([^}]*)\\}`, "m").exec(FLOW)?.[1] ?? "");
		const wrap = (selector: string) => {
			const body = rule(selector);
			const value = (name: string) => body.find((declaration) => declaration.name === name)?.value;
			return `${value("box-sizing")} ${value("max-width")}`;
		};

		expect(wrap(".salt-flow-step")).toBe("content-box var(--gx-diagram-wrap-node)");
		for (const selector of [".salt-flow-label", ".salt-flow-note", ".salt-flow-question"])
			expect(wrap(selector)).toBe("content-box var(--gx-diagram-wrap-label)");
	});

	test("the title stands at the start of the kit's title band, as over every diagram", () => {
		const heading = /^\.salt-flow-heading \{([^}]*)\}/m.exec(FLOW)?.[1] ?? "";

		expect(heading).toContain("var(--gx-diagram-title-band)");
		expect(heading).toContain("align-self: flex-start;");
		expect(heading).not.toContain("text-align");
	});

	test("a mockup takes its text, card and line colours from the kit", () => {
		expect(CSS).not.toMatch(/--salt-(fg|muted|line|card)\b/);
	});

	test("the canvas carries only kit values Salt reads", () => {
		const read = new Set(Array.from(CSS.matchAll(/var\((--gx-diagram-[\w-]+)\)/g), ([, name]) => name));
		expect(Object.keys(DIAGRAM_CSS_VARS).filter((name) => !read.has(name))).toEqual([]);
	});

	test("every kit value the flow uses is one the canvas carries", () => {
		const used = new Set(Array.from(FLOW.matchAll(/var\((--gx-diagram-[\w-]+)\)/g), ([, name]) => name));
		expect([...used].filter((name) => !(name in DIAGRAM_CSS_VARS))).toEqual([]);
	});
});
