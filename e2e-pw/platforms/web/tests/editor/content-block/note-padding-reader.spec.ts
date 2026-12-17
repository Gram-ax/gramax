import { expect } from "@playwright/test";
import { catalogTest } from "@web/fixtures/catalog.fixture";

// A reader sees the note's body one wrapper deeper than the editor does (`.admonition-content > .paragraph`),
// so the reset of the first and last block's margins has to reach through that wrapper too; otherwise the
// note is a block margin taller at that edge.
const ARTICLE = [
	"---",
	"title: Notes",
	"---",
	"",
	'<note type="info" title="Ends with a paragraph">',
	"",
	"The last block is a paragraph.",
	"",
	"</note>",
	"",
	'<note type="tip" title="Ends with a list">',
	"",
	"- one",
	"- two",
	"",
	"</note>",
	"",
	'<note type="danger">',
	"",
	"```",
	"starts with code",
	"```",
	"",
	"Then a paragraph.",
	"",
	"</note>",
	"",
	"After the notes.",
	"",
].join("\n");

catalogTest.use({
	isReadOnly: true,
	startUrl: "/-/-/-/-/editor/untitled",
	files: { editor: { "untitled.md": ARTICLE, "doc-root.yml": "syntax: xml\n" } },
});

catalogTest.describe("Note padding for a reader", () => {
	catalogTest("is the same at the top and the bottom edge of every expanded note", async ({ sharedPage }) => {
		await expect(sharedPage.getByText("After the notes.", { exact: true })).toBeVisible();
		const notes = await sharedPage.evaluate(() =>
			[...document.querySelectorAll(".admonition")].map((note) => {
				const box = note.getBoundingClientRect();
				const visible = [
					...note.querySelectorAll(".admonition-heading, .admonition-content .paragraph > *"),
				].filter((child) => child.getBoundingClientRect().height > 0);
				return {
					text: (note as HTMLElement).innerText,
					padding: Number.parseFloat(getComputedStyle(note).paddingTop),
					top: visible[0].getBoundingClientRect().top - box.top,
					bottom: box.bottom - visible[visible.length - 1].getBoundingClientRect().bottom,
				};
			}),
		);
		expect(notes).toHaveLength(3);

		for (const note of notes) {
			expect.soft(note.top, `top edge of "${note.text}"`).toBeCloseTo(note.padding, 0);
			expect.soft(note.bottom, `bottom edge of "${note.text}"`).toBeCloseTo(note.padding, 0);
		}
	});
});
