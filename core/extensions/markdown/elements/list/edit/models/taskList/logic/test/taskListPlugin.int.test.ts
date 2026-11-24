import { tokenOutline } from "@ext/markdown/elements/list/edit/models/listItem/logic/test/tokenOutline";

describe("taskListPlugin", () => {
	describe("a checkbox marks the item and its list, and leaves the text", () => {
		it.each([
			["* [x] Просто текст", 'ul[contains-task-list=true](li[checked=true](p("Просто текст")))'],
			["* [X] **жирный**", 'ul[contains-task-list=true](li[checked=true](p("жирный")))'],
			["* [ ] [ссылка](https://example.com)", 'ul[contains-task-list=true](li[checked=false](p("ссылка")))'],
		])("reads %j as %s", (markdown, outline) => {
			expect(tokenOutline(markdown)).toBe(outline);
		});
	});

	describe("a block after the checkbox stays a block of the item", () => {
		it.each([
			["* [ ] > заметка", 'ul[contains-task-list=true](li[checked=false](quote(p("заметка"))))'],
			[
				"* [x] <note>\n\n   заметка\n\n   </note>",
				'ul[contains-task-list=true](li[checked=true](note(p("заметка"))))',
			],
			["* [ ] - список", 'ul[contains-task-list=true](li[checked=false](p("") ul(li(p("список")))))'],
		])("reads %j as %s", (markdown, outline) => {
			expect(tokenOutline(markdown)).toBe(outline);
		});
	});

	test("an item without a checkbox is a plain list item", () => {
		expect(tokenOutline("- Просто пункт")).toBe('ul(li(p("Просто пункт")))');
	});
});
