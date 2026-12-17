import { buildTextDirective, findTextMatch, parseTextDirective } from "./textFragment";

const TEXT =
	"В разделе Условия контейнер слушает порт 8080, поэтому. В разделе Как открыть контейнер слушает порт 8080 и ждёт.";
const SECOND = TEXT.lastIndexOf("порт 8080");

describe("parseTextDirective", () => {
	test("reads a plain fragment", () => {
		expect(parseTextDirective("порт%208080")).toEqual({
			start: "порт 8080",
			end: undefined,
			prefix: undefined,
			suffix: undefined,
		});
	});

	test("reads the surroundings and the end of a range", () => {
		expect(parseTextDirective("a%20b-,start,end,-c%20d")).toEqual({
			start: "start",
			end: "end",
			prefix: "a b",
			suffix: "c d",
		});
	});

	test("does not take a hyphen inside the fragment for the surroundings", () => {
		expect(parseTextDirective("Wi-Fi")?.start).toBe("Wi-Fi");
		expect(parseTextDirective("a-")?.start).toBe("a-");
	});

	test.each(["", "%E0%A4%A", "a,b,c"])("rejects %j", (param) => {
		expect(parseTextDirective(param)).toBeNull();
	});
});

describe("buildTextDirective", () => {
	test("encodes the hyphen, the comma and the ampersand inside the terms", () => {
		const directive = buildTextDirective({ start: "Wi-Fi, 5 & 6", prefix: "сеть-", suffix: ",-x&y" });

		expect(directive).toBe("text=%D1%81%D0%B5%D1%82%D1%8C%2D-,Wi%2DFi%2C%205%20%26%206,-%2C%2Dx%26y");
	});

	test("leaves out a blank surrounding", () => {
		expect(buildTextDirective({ start: "порт", prefix: " ", suffix: "" })).toBe("text=%D0%BF%D0%BE%D1%80%D1%82");
	});

	test("is read back into the same terms", () => {
		const query = { start: "a-,b", prefix: "до - , &", suffix: "после,-" };

		expect(parseTextDirective(buildTextDirective(query).slice("text=".length))).toEqual({
			...query,
			end: undefined,
		});
	});
});

describe("findTextMatch", () => {
	test("the surroundings pick the second of two equal quotes", () => {
		const match = findTextMatch(TEXT, {
			start: "порт 8080",
			prefix: "открыть контейнер слушает",
			suffix: " и ждёт",
		});

		expect(match?.start).toBe(SECOND);
	});

	test("the surroundings tolerate spaces at their edges", () => {
		expect(findTextMatch(TEXT, { start: "порт 8080", suffix: ", поэтому" })?.start).toBe(TEXT.indexOf("порт 8080"));
	});

	test("takes the first occurrence when the surroundings do not tell", () => {
		expect(findTextMatch(TEXT, { start: "порт 8080" })?.start).toBe(TEXT.indexOf("порт 8080"));
		expect(findTextMatch(TEXT, { start: "порт 8080", prefix: "нет такого" })?.start).toBe(
			TEXT.indexOf("порт 8080"),
		);
	});

	test("an end term extends the match", () => {
		const match = findTextMatch(TEXT, { start: "контейнер", end: "поэтому" });

		expect(TEXT.slice(match.start, match.end)).toBe("контейнер слушает порт 8080, поэтому");
	});

	test("a missing quote is a miss", () => {
		expect(findTextMatch(TEXT, { start: "порт 9090", prefix: "открыть" })).toBeNull();
	});

	test("ignores the letter case of the quote and of the surroundings", () => {
		const text = "Порт 8080 открыт. Как открыть: порт 8080 и ждёт";

		expect(findTextMatch(text, { start: "Порт 8080", prefix: "Как открыть:" })?.start).toBe(
			text.lastIndexOf("порт 8080"),
		);
	});

	test("keeps the positions when a lowercase letter is longer than the original", () => {
		const text = "İİ foo bar";
		const match = findTextMatch(text, { start: "FOO" });

		expect(text.slice(match.start, match.end)).toBe("foo");
	});

	test("looks for the end of a range once however many starts there are", () => {
		const text = "и ".repeat(50_000);
		const indexOf = jest.spyOn(String.prototype, "indexOf");

		try {
			expect(findTextMatch(text, { start: "и", end: "нет такого конца" })).not.toBeNull();
			const searchesForTheEnd = indexOf.mock.calls.filter(([needle]) => needle === "нет такого конца");

			expect(searchesForTheEnd.length).toBeLessThanOrEqual(2);
		} finally {
			indexOf.mockRestore();
		}
	});

	test("an end that is far away is found for the start in front of it", () => {
		const text = `${"и ".repeat(1000)}конец${" и".repeat(1000)}`;
		const match = findTextMatch(text, { start: "и", end: "конец" });

		expect(text.slice(match.start, match.end)).toMatch(/^и и.*конец$/);
	});
});
