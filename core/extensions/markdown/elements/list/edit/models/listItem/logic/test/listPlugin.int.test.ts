import { tokenOutline } from "./tokenOutline";

describe("listPlugin", () => {
	describe("an item that opens with a list gets an empty paragraph before it", () => {
		it.each([
			["1. - nested same line", 'ol(li(p("") ul(li(p("nested same line")))))'],
			["- 1. nested same line", 'ul(li(p("") ol(li(p("nested same line")))))'],
			["1.\n   - nested after one newline", 'ol(li(p("") ul(li(p("nested after one newline")))))'],
			["- - text that starts with dash", 'ul(li(p("") ul(li(p("text that starts with dash")))))'],
			["1. 2. inside content", 'ol(li(p("") ol[start=2](li(p("inside content")))))'],
			["1.    - nested with spaces", 'ol(li(p("") ul(li(p("nested with spaces")))))'],
			["1.\t- nested with tab", 'ol(li(p("") ul(li(p("nested with tab")))))'],
			["1.\n\t - indented nested", 'ol(li(p("") ul(li(p("indented nested")))))'],
			[
				"- [ ] - inner dash after checkbox",
				'ul[contains-task-list=true](li[checked=false](p("") ul(li(p("inner dash after checkbox")))))',
			],
		])("reads %j as %s", (markdown, outline) => {
			expect(tokenOutline(markdown)).toBe(outline);
		});
	});

	describe("a numbered line at the item's content indent is its sublist, whatever the number", () => {
		it.each([
			[
				"1. item text\n   2. continues as its sublist",
				'ol(li(p("item text") ol[start=2](li(p("continues as its sublist")))))',
			],
			["- item text\n  2. sub two", 'ul(li(p("item text") ol[start=2](li(p("sub two")))))'],
		])("reads %j as %s", (markdown, outline) => {
			expect(tokenOutline(markdown)).toBe(outline);
		});
	});

	describe("other marker lines stay what CommonMark makes of them", () => {
		it.each([
			["1.\n- nested after one newline", 'ol(li()) ul(li(p("nested after one newline")))'],
			["1.\n2. next same-type", 'ol(li() li(p("next same-type")))'],
			["1.\n\n- separated by blank line", 'ol(li()) ul(li(p("separated by blank line")))'],
			["-*- not a marker, just text", 'p("-*- not a marker, just text")'],
			["-\n- next bullet after newline (same type)", 'ul(li() li(p("next bullet after newline (same type)")))'],
			["1.\n* nested with star after number", 'ol(li()) ul(li(p("nested with star after number")))'],
			["1.\n10. next numbered", 'ol(li() li(p("next numbered")))'],
			["1. some text - looks like marker later", 'ol(li(p("some text - looks like marker later")))'],
			["- parent\n\t- child", 'ul(li(p("parent") ul(li(p("child")))))'],
			["-\n  \n1. after blank line", 'ul(li()) ol(li(p("after blank line")))'],
		])("reads %j as %s", (markdown, outline) => {
			expect(tokenOutline(markdown)).toBe(outline);
		});
	});
});
