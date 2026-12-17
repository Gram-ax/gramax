import type { DiffFlattenTreeAnyItem } from "@ext/git/core/GitDiffItemCreator/RevisionDiffPresenter";
import { getDiscardPaths } from "@ext/git/core/GitPublish/logic/getDiscardPaths";

const file = (path: string) => ({ filePath: { path, oldPath: path } });

describe("getDiscardPaths", () => {
	test("discards the settings row with every settings file under it", () => {
		const settingsRow = {
			type: "resource",
			filepath: { new: ".doc-root.yaml", old: ".doc-root.yaml" },
			resources: [file("logo.svg"), file(".gitattributes")],
		} as DiffFlattenTreeAnyItem;

		expect(new Set(getDiscardPaths(settingsRow))).toEqual(
			new Set([".doc-root.yaml", "logo.svg", ".gitattributes"]),
		);
	});

	test("discards an article with its resources", () => {
		const article = {
			type: "item",
			filepath: { new: "install.md", old: "install.md" },
			resources: [file("install/schema.png")],
		} as DiffFlattenTreeAnyItem;

		expect(new Set(getDiscardPaths(article))).toEqual(new Set(["install.md", "install/schema.png"]));
	});
});
