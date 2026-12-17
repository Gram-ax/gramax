import { maskByKey, sanitizeLogLine, sanitizeString, scrubText } from "./redactSecrets";

describe("text of an error message", () => {
	test.each([
		["an email", "denied for ivan.petrov@example.com on push", "denied for <email> on push"],
		["a macOS home directory", "no file '/Users/ivan/Docs/a.md'", "no file '~/Docs/a.md'"],
		["a Linux home directory", "at /home/ivan/docs", "at ~/docs"],
		["a Windows home directory", "at C:\\Users\\ivan\\docs", "at ~\\docs"],
		["a JSON-escaped Windows home directory", '"C:\\\\Users\\\\ivan\\\\docs"', '"~\\\\docs"'],
		[
			"credentials in a URL",
			"clone https://oauth2:abc123@git.example.com/a.git",
			"clone https://<redacted>@git.example.com/a.git",
		],
		[
			"a token in a query",
			"GET https://a.io/x?page=1&access_token=abc123",
			"GET https://a.io/x?page=1&access_token=<redacted>",
		],
		["a bearer header", "Authorization: Bearer abcdefghijkl", "Authorization: Bearer <redacted>"],
		["a GitLab token", "bad glpat-abcdefgh123 given", "bad <redacted> given"],
		["a JWT", "bad eyJhbGciOiJIUzI1.eyJzdWIiOiIxMjM0.SflKxwRJSMeKKF2", "bad <redacted>"],
		["a username argument", 'Args: {"username": "ivan"}', 'Args: {"username": "<redacted>"}'],
	])("loses %s", (_, text, expected) => {
		expect(scrubText(text)).toBe(expected);
	});

	test.each([
		["an ssh remote", "git@github.com:org/repo.git"],
		["a path inside a URL", "https://example.com/home/page"],
		["a relative path", "catalog/.git/config"],
		["a commit hash", "4f1c2a9d8e7b6a5f4c3d2e1f0a9b8c7d6e5f4a3b"],
	])("keeps %s", (_, text) => {
		expect(scrubText(text)).toBe(text);
	});
});

describe("string captured as an argument or a result", () => {
	test("a path stays readable", () => {
		expect(sanitizeString("catalog/Новый раздел/статья.md")).toBe("catalog/Новый раздел/статья.md");
	});

	test("a long path with spaces in its names stays readable", () => {
		const path = "/mnt/docs/Регламенты отдела продаж/Работа с клиентами/Порядок обработки обращений.md";
		expect(sanitizeString(path)).toBe(path);
		expect(sanitizeString(path.slice(1))).toBe(path.slice(1));
	});

	test("a long sentence that ends with a file name counts as text", () => {
		const sentence =
			"Я переписал раздел про обработку обращений и положил его вместе с примерами в docs/обращения.md";
		expect(sanitizeString(sentence)).toBe(`<text ${sentence.length} chars>`);
	});

	test("anything with a line break counts as text, however short", () => {
		expect(sanitizeString("one\ntwo")).toBe("<text 7 chars>");
	});

	test("a long sentence counts as text", () => {
		const sentence = "слово ".repeat(20);
		expect(sanitizeString(sentence)).toBe(`<text ${sentence.length} chars>`);
	});

	test("a long unbroken string counts as text", () => {
		expect(sanitizeString("x".repeat(600))).toBe("<text 600 chars>");
	});
});

describe("value under a known key", () => {
	test.each(["userEmail", "authorEmail", "mail", "userName", "phone", "user", "author", "login"])(
		"%s identifies a person and goes whole",
		(key) => {
			expect(maskByKey(key, { id: 1 })).toBe("<redacted>");
		},
	);

	test("what the user wrote leaves only its length", () => {
		expect(maskByKey("text", "привет")).toBe("<text 6 chars>");
		expect(maskByKey("content", [{ type: "paragraph" }])).toBe("<redacted>");
	});

	test("the text of a failure stays, without what is sensitive in it", () => {
		expect(maskByKey("errorMessage", "no access for a@b.io\nretry later")).toBe(
			"no access for <email>\nretry later",
		);
	});

	test("an absent value stays absent, an unknown key is left to the walker", () => {
		expect(maskByKey("email", null)).toBeUndefined();
		expect(maskByKey("path", "a/b.md")).toBeUndefined();
	});
});

describe("a line already on disk", () => {
	test("keeps what explains a failure", () => {
		const line = JSON.stringify({
			attrs: { path: "catalog/article.md" },
			duration: 34,
			error: "Failed to read\n    at open (index.js:1:1)",
			name: "fs.read",
		});

		expect(JSON.parse(sanitizeLogLine(line))).toEqual(JSON.parse(line));
	});

	test("keeps the stack of an exception a span recorded", () => {
		const exception = {
			"exception.type": "Error",
			"exception.message": "Search worker request failed for catalog docs",
			"exception.stacktrace": "Error: Search worker request failed\n    at handle (worker.ts:194:21)",
		};
		const line = JSON.stringify({ events: [{ name: "exception", attributes: exception }], name: "search" });

		expect(JSON.parse(sanitizeLogLine(line)).events[0].attributes).toEqual(exception);
	});

	test("masks what the rules for new records mask", () => {
		const line = JSON.stringify({
			attrs: { author: "Reader", content: "article text", token: "abc" },
			name: "save",
		});

		expect(JSON.parse(sanitizeLogLine(line))).toMatchObject({
			attrs: { author: expect.not.stringContaining("Reader"), content: "<text 12 chars>", token: "<redacted>" },
		});
	});

	test("cleaning twice changes nothing", () => {
		const once = sanitizeLogLine(JSON.stringify({ attrs: { content: "article text" }, name: "save" }));

		expect(sanitizeLogLine(once)).toBe(once);
	});
});
