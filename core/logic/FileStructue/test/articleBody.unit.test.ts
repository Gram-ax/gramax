import articleBody from "@core/FileStructue/articleBody";

const wrapped = (mine: string) =>
	["<<<<<<< Updated upstream", "=======", mine, ">>>>>>> Stashed changes", "# On-call duty", "", "Body.", ""].join(
		"\n",
	);

describe("articleBody", () => {
	test("takes the body of an ordinary article", () => {
		expect(articleBody("---\ntitle: Guide\n---\n\nBody.\n")).toBe("Body.");
	});

	test("takes the body of a file with no property block at all", () => {
		expect(articleBody("# Heading\n\nBody.\n")).toBe("# Heading\n\nBody.");
	});

	// Git wraps the whole block when one side removed or rewrote all of it. The region is the
	// properties, not the article: leaving it in the body prints the block as text.
	test("leaves out a property block git wrapped in markers", () => {
		expect(articleBody(wrapped("---\norder: 3\ntitle: On-call duty\n---\n"))).toBe("# On-call duty\n\nBody.");
	});

	test("keeps a wrapped region that is not only properties", () => {
		const both = wrapped("---\ntitle: On-call duty\n---\n\nA paragraph one side added.");

		expect(articleBody(both)).toBe(both.trim());
	});

	test("keeps a wrapped region whose side carries a line of its own equals signs", () => {
		const both = wrapped("---\ntitle: On-call duty\n---\n\nTitle\n========");

		expect(articleBody(both)).toBe(both.trim());
	});

	test("keeps the body when the block between the delimiters cannot be read", () => {
		expect(articleBody("---\ntitle: [unclosed\n---\n\nBody.\n")).toBe("Body.");
	});
});
