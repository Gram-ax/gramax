import resolveResourceTypeByExtension from "@ext/git/actions/Publish/logic/utils/resolveResourceTypeByExtension";

describe("resolveResourceTypeByExtension", () => {
	test("reads the kinds it knows by their extension", () => {
		expect(resolveResourceTypeByExtension("png")).toBe("image");
		expect(resolveResourceTypeByExtension("json")).toBe("text");
		expect(resolveResourceTypeByExtension("docx")).toBe("unknown");
	});

	// `Path.extension` reads a leading dot as the name, so `.gitignore` arrives here with nothing at
	// all — and it used to answer "unknown", which is the screen that says there is no preview.
	test("takes a file with no extension for text", () => {
		expect(resolveResourceTypeByExtension(null)).toBe("text");
		expect(resolveResourceTypeByExtension("")).toBe("text");
	});
});
