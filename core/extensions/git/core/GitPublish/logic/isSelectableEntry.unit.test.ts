import type { DiffFlattenTreeAnyItem } from "@ext/git/core/GitDiffItemCreator/RevisionDiffPresenter";
import { isSelectableEntry } from "@ext/git/core/GitPublish/logic/isSelectableEntry";

const entry = (fields: Partial<DiffFlattenTreeAnyItem>) => fields as DiffFlattenTreeAnyItem;

describe("isSelectableEntry", () => {
	test("an article is selected on its own", () => {
		expect(isSelectableEntry(entry({ type: "item" }))).toBe(true);
	});

	test("a resource of an article goes with the article", () => {
		const resource = entry({ type: "resource", parentPath: { path: "prd/_index.md", oldPath: "prd/_index.md" } });

		expect(isSelectableEntry(resource)).toBe(false);
	});

	test("a resource no article uses is selected on its own", () => {
		expect(isSelectableEntry(entry({ type: "resource", parentPath: { path: null, oldPath: null } }))).toBe(true);
	});

	test("a settings file goes with its settings row", () => {
		expect(isSelectableEntry(entry({ type: "resource", ownerPath: ".doc-root.yaml" }))).toBe(false);
	});

	test("a group is not selected", () => {
		expect(isSelectableEntry(entry({ type: "node" }))).toBe(false);
	});
});
