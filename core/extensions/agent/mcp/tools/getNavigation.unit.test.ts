import Path from "@core/FileProvider/Path/Path";
import { ItemType } from "@core/FileStructue/Item/ItemType";
import type { AgentMode } from "../../core/agentMode";
import { CatalogItemLookup } from "../utils/catalogPaths";
import { renderNavigationTree } from "./getNavigation";

let mockMode: AgentMode = "full";
jest.mock("../../core/agentMode", () => ({ getAgentMode: () => mockMode }));

const item = (type: ItemType, path: string, title: string, items?: unknown[]) => ({
	type,
	ref: { path: new Path(`docs/${path}`) },
	getTitle: () => title,
	items,
});

const catalog = {
	name: "docs",
	getRootCategory: () => root,
	getRootCategoryRef: () => ({ path: new Path("docs/doc-root.yml") }),
	getRepositoryRelativePath: (ref: { path: Path }) => new Path(ref.path.value.replace(/^docs\//, "")),
} as never;

const root = item(ItemType.category, "doc-root.yml", "Docs", [
	item(ItemType.article, "intro.md", "Intro"),
	item(ItemType.category, "guides/_index.md", "Guides", [item(ItemType.article, "guides/setup.md", "Setup")]),
	item(ItemType.category, "drafts/_index.md", "Drafts", []),
]);

describe("renderNavigationTree", () => {
	beforeEach(() => {
		mockMode = "full";
		jest.spyOn(CatalogItemLookup, "canRead").mockReturnValue(true);
	});

	afterEach(() => {
		jest.restoreAllMocks();
	});

	// An empty section is named like an article: there is nothing under it to read by its path.
	test("indents by level and gives a path only to a section with children", () => {
		expect(renderNavigationTree({} as never, catalog, root as never, 2).split("\n")).toEqual([
			'раздел "Docs"',
			'  статья "Свойства каталога" [@properties]',
			'  статья "Intro"',
			'  раздел "Guides" [guides/]',
			'    статья "Setup"',
			'  раздел "Drafts"',
		]);
	});

	test("cuts the tree at the requested depth and counts the hidden children", () => {
		expect(renderNavigationTree({} as never, catalog, root as never, 1).split("\n")).toEqual([
			'раздел "Docs"',
			'  статья "Свойства каталога" [@properties]',
			'  статья "Intro"',
			'  раздел "Guides" [guides/] … (+1)',
			'  раздел "Drafts"',
		]);
	});
	test("lists the properties document right under the catalog root in the editor", () => {
		mockMode = "full";

		expect(renderNavigationTree({} as never, catalog, root as never, 3).split("\n")[1]).toBe(
			'  статья "Свойства каталога" [@properties]',
		);
	});

	test("does not list it under a section", () => {
		mockMode = "full";

		expect(renderNavigationTree({} as never, catalog, root.items[1] as never, 3)).not.toContain("@properties");
	});

	test("does not list it on the docportal", () => {
		mockMode = "readOnly";

		expect(renderNavigationTree({} as never, catalog, root as never, 3)).not.toContain("@properties");
	});
});
