import { siteCopyPath } from "./siteCopyLayout";

describe("siteCopyPath", () => {
	it("keeps the paths of a whole catalog", () => {
		expect(siteCopyPath("", "guide/setup.md")).toBe("guide/setup.md");
	});

	it("keeps a section as the folder at the root, with its page", () => {
		expect(siteCopyPath("docs/guide", "docs/guide/_index.md")).toBe("guide/_index.md");
		expect(siteCopyPath("docs/guide", "docs/guide/advanced/tuning.md")).toBe("guide/advanced/tuning.md");
		expect(siteCopyPath("guide", "guide/setup.md")).toBe("guide/setup.md");
	});

	it("puts an article and the files of its folder in the root", () => {
		expect(siteCopyPath("guide/setup.md", "guide/setup.md")).toBe("setup.md");
		expect(siteCopyPath("guide/setup.md", "guide/setup.png")).toBe("setup.png");
	});

	it("turns the page of a section published as an article into an article named after the section", () => {
		expect(siteCopyPath("guide/advanced/_index.md", "guide/advanced/_index.md")).toBe("advanced.md");
		expect(siteCopyPath("guide/advanced/_index.md", "guide/advanced/tuning.png")).toBe("tuning.png");
	});

	it("moves the catalog settings to the root and keeps .gramax in place", () => {
		expect(siteCopyPath("docs/a/guide", "docs/.doc-root.yaml")).toBe(".doc-root.yaml");
		expect(siteCopyPath("docs/a/guide", ".gramax/snippets/note.md")).toBe(".gramax/snippets/note.md");
	});

	it("places a file next to the section at the root of the copy, where the section's links to it lead", () => {
		expect(siteCopyPath("docs/guide", "docs/shared.png")).toBe("shared.png");
	});

	it("has no place for a file above the folder of the section or of the article", () => {
		expect(siteCopyPath("docs/guide", "shared.png")).toBeNull();
		expect(siteCopyPath("docs/guide/setup.md", "docs/shared.png")).toBeNull();
	});
});
