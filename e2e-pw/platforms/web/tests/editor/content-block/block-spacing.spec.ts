import { readFileSync } from "node:fs";
import { expect, type Locator } from "@playwright/test";
import { dropFocus } from "@utils/snapshot";
import { editorTest } from "@web/fixtures/editor.fixture";
import { MP4 } from "@web/utils/videoFiles";

const IMAGE = readFileSync(new URL("./data/img.png", import.meta.url));
const DRAWIO_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="211px" height="101px" viewBox="-0.5 -0.5 211 101" content="&lt;mxfile&gt;&lt;/mxfile&gt;"><rect x="0" y="20" width="120" height="60"/></svg>`;

editorTest.use({
	files: {
		editor: {
			"untitled.md": "",
			"doc-root.yml": "syntax: xml\n",
			"img.png": Array.from(IMAGE),
			"untitled.mp4": Array.from(MP4),
			"untitled.svg": DRAWIO_SVG,
		},
	},
});

const BLOCKS: Record<string, { markdown: string[]; edge: (body: Locator) => Locator }> = {
	diagram: {
		markdown: ["```mermaid", "sequenceDiagram", "  A->>B: Hi", "```"],
		edge: (body) => body.getByText("Hi", { exact: true }),
	},
	flowchart: {
		markdown: ["```mermaid", "graph LR", "  A --> B", "```"],
		edge: (body) => body.getByRole("img").filter({ hasText: "B" }),
	},
	tabs: {
		markdown: ["<tabs>", '  <tab name="One">', "", "Inside the tab.", "", "  </tab>", "</tabs>"],
		edge: (body) => body.getByText("Inside the tab.", { exact: true }),
	},
	table: { markdown: ["| A | B |", "|---|---|", "| 1 | 2 |"], edge: (body) => body.getByRole("row") },
	note: {
		markdown: ['<note type="info" title="Note">', "", "Inside the note.", "", "</note>"],
		edge: (body) => body.getByText("Inside the note.", { exact: true }),
	},
};

const picture = (alt: string) => `<image src="./img.png" alt="${alt}" width="200px" height="200px" />`;

const MORE_BLOCKS: Record<string, { markdown: string[]; edge: (body: Locator) => Locator }> = {
	image: {
		markdown: ["![Picture](./img.png){width=200px height=200px}"],
		edge: (body) => body.getByRole("img", { name: "Picture", exact: true }),
	},
	"image with a caption": {
		markdown: ['![Picture](./img.png "Caption text."){width=200px height=200px}'],
		edge: (body) => body.getByRole("img", { name: "Picture", exact: true }),
	},
	gallery: {
		markdown: ["<gallery>", picture("First"), "", picture("Second"), "</gallery>"],
		edge: (body) => body.getByRole("img", { name: "Second", exact: true }),
	},
	video: {
		markdown: ['<video path="./untitled.mp4" width="160px" height="90px" />'],
		edge: (body) => body.getByRole("figure"),
	},
	drawio: {
		markdown: ['<drawio path="./untitled.svg" width="211px" height="101px"/>'],
		edge: (body) => body.getByTestId("drawio").getByRole("img"),
	},
	"drawio with a caption": {
		markdown: ['<drawio path="./untitled.svg" width="211px" height="101px" title="Caption text."/>'],
		edge: (body) => body.getByTestId("drawio").getByRole("img"),
	},
	code: { markdown: ["```", "let answer = 42;", "```"], edge: (body) => body.getByText("let answer = 42;") },
	quote: { markdown: ["> Quoted text."], edge: (body) => body.getByText("Quoted text.", { exact: true }) },
};

// A table keeps room above and below it for its row and column controls, so it stands further off than the rest.
const SPACED_BLOCKS = Object.entries({ ...BLOCKS, ...MORE_BLOCKS }).filter(([name]) => name !== "table");

// How far, past the space under a paragraph, the text around a block stands from what the block shows: its pictures,
// tables, backgrounds, borders and caption, not the empty room inside its box. Within a pixel counts as the same.
const offsetsAround = (root: HTMLElement) => {
	const isShown = (element: Element, block: Element) => {
		const style = getComputedStyle(element);
		const box = element.getBoundingClientRect();
		if (!box.width || !box.height || style.visibility !== "visible") return false;
		for (let up: Element | null = element; up && up !== block.parentElement; up = up.parentElement)
			if (getComputedStyle(up).opacity === "0") return false;
		return (
			/^(img|svg|video|iframe|canvas|table)$/i.test(element.tagName) ||
			element.matches(".resource-caption.visible") ||
			style.backgroundColor !== "rgba(0, 0, 0, 0)" ||
			["Top", "Bottom", "Left"].some((side) => parseFloat(style.getPropertyValue(`border-${side}-width`)) > 0)
		);
	};
	const children = [...root.children];
	const above = children.find((child) => child.textContent === "Paragraph above.");
	const below = children.find((child) => child.textContent === "Paragraph below.");
	const blocks = children.slice(children.indexOf(above) + 1, children.indexOf(below));
	const shown = blocks
		.flatMap((block) => [block, ...block.querySelectorAll("*")].filter((element) => isShown(element, block)))
		.map((element) => element.getBoundingClientRect());
	const space = parseFloat(getComputedStyle(above).marginBottom);
	const offset = (gap: number) => (Math.abs(gap - space) <= 1 ? 0 : Math.round(gap - space));
	return {
		above: offset(Math.min(...shown.map((box) => box.top)) - above.getBoundingClientRect().bottom),
		below: offset(below.getBoundingClientRect().top - Math.max(...shown.map((box) => box.bottom))),
	};
};

editorTest.describe("Space around blocks", () => {
	editorTest("text below a block is as far from it as text above", async ({ editor, sharedPage }) => {
		for (const [name, { markdown, edge }] of Object.entries(BLOCKS))
			await editorTest.step(`text below a ${name} is as far from it as text above`, async () => {
				await editor.setMarkdown(["Paragraph above.", "", ...markdown, "", "Paragraph below."].join("\n"));
				await expect(edge(editor.body).last()).toBeVisible();

				// A block under the pointer shows its toolbar.
				await sharedPage.mouse.move(0, 0);
				await dropFocus(sharedPage);
				// Action icons differ by up to 17 pixels in CI; the block spacing stays identical.
				await expect.soft(editor.body).toHaveScreenshot(`space-around-${name}.png`, {
					maxDiffPixels: 20,
				});
			});
	});

	editorTest(
		"every block stands as far from the text around it as a paragraph from the next",
		async ({ editor, sharedPage }) => {
			// Each block that fails waits out its poll; the others are still measured and reported.
			editorTest.slow();
			for (const [name, { markdown, edge }] of SPACED_BLOCKS)
				await editorTest.step(name, async () => {
					await editor.setMarkdown(["Paragraph above.", "", ...markdown, "", "Paragraph below."].join("\n"));
					await expect(edge(editor.body).last()).toBeVisible();
					await sharedPage.mouse.move(0, 0);
					await dropFocus(sharedPage);

					await expect
						.configure({ soft: true })
						.poll(() => editor.proseMirror.evaluate(offsetsAround), { message: name })
						.toEqual({ above: 0, below: 0 });
				});
		},
	);
});
