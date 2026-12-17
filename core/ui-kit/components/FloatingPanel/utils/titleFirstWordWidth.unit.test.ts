import { titleFirstWordWidth } from "./titleFirstWordWidth";

// jsdom lays nothing out: a range is as wide as 10px a letter of what it holds.
beforeAll(() => {
	Range.prototype.getBoundingClientRect = function (this: Range) {
		return { width: this.toString().length * 10 } as DOMRect;
	};
});

const title = (html: string) => {
	const element = document.createElement("span");
	element.innerHTML = html;
	return element;
};

describe("titleFirstWordWidth", () => {
	test("keeps room for the first word of a long title, not for the whole title", () => {
		expect(titleFirstWordWidth(title("Комментарии читателей"))).toBe(110);
	});

	test("takes a one-word title whole and skips the leading space", () => {
		expect(titleFirstWordWidth(title("  Комментарии"))).toBe(110);
	});

	test("asks for no room without a title", () => {
		expect(titleFirstWordWidth(title(""))).toBe(0);
		expect(titleFirstWordWidth(null)).toBe(0);
	});
});
