import FileStructure from "@core/FileStructue/FileStructure";

const conflicted = [
	"---",
	"<<<<<<< HEAD",
	"title: Mine",
	"=======",
	"title: Theirs",
	">>>>>>> origin/master",
	"---",
	"",
	"The body both sides kept.",
	"",
].join("\n");

// The backend is handed in so the constructor does not resolve one: `parseMarkdown` is pure over its
// argument and touches neither the file provider nor the backend.
const fileStructure = () => new FileStructure(null as never, false, [], {} as never);

describe("parseMarkdown", () => {
	test("keeps the body of an article whose property block cannot be read", () => {
		const parsed = fileStructure().parseMarkdown(conflicted);

		expect(parsed.content).toBe("The body both sides kept.");
		expect(parsed.props).toEqual({});
		expect(parsed.error).toBeInstanceOf(Error);
	});

	test("says nothing about properties it could read", () => {
		const parsed = fileStructure().parseMarkdown("---\ntitle: Guide\n---\n\nBody.\n");

		expect(parsed.props).toEqual({ title: "Guide" });
		expect(parsed.error).toBeUndefined();
	});
});
