import { printableArgs } from "./printableArgs";

describe("printableArgs", () => {
	test("prints written text as its length, not the text of the article", () => {
		const printed = JSON.parse(printableArgs({ path: "docs/article.md", content: "---\ntitle: Secret\n---\n" }));

		expect(printed).toEqual({ path: "docs/article.md", content: "<text 22 chars>" });
	});

	test("prints binary content as its size", () => {
		const printed = JSON.parse(printableArgs({ path: "docs/clip.mp4", content: new Uint8Array(1024) }));

		expect(printed).toEqual({ path: "docs/clip.mp4", content: "<binary 1024 bytes>" });
	});

	test("prints other arguments as they are", () => {
		expect(JSON.parse(printableArgs({ path: "docs", recursive: true }))).toEqual({ path: "docs", recursive: true });
	});
});
