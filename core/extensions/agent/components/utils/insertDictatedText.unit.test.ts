import { insertDictatedText } from "./insertDictatedText";

describe("insertDictatedText", () => {
	it("fills an empty draft", () => {
		expect(insertDictatedText("", "привет", 0, 0)).toEqual({ value: "привет", cursor: 6 });
	});

	it("appends after the written text with a space", () => {
		expect(insertDictatedText("Сделай", "отчёт", 6, 6)).toEqual({ value: "Сделай отчёт", cursor: 12 });
	});

	it("inserts at the cursor and separates both sides", () => {
		expect(insertDictatedText("ab", "X", 1, 1)).toEqual({ value: "a X b", cursor: 3 });
	});

	it("does not double existing whitespace", () => {
		expect(insertDictatedText("a \nb", "X", 2, 2)).toEqual({ value: "a X\nb", cursor: 3 });
	});

	it("replaces the selected text", () => {
		expect(insertDictatedText("one two three", "2", 4, 7)).toEqual({ value: "one 2 three", cursor: 5 });
	});
});
