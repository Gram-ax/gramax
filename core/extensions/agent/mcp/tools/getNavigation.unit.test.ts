import Path from "@core/FileProvider/Path/Path";
import { ItemType } from "@core/FileStructue/Item/ItemType";
import type { AgentMode } from "../../core/agentMode";
import { CatalogItemLookup } from "../utils/catalogPaths";
import { renderNavigationTree } from "./getNavigation";

let mockMode: AgentMode = "full";
jest.mock("../../core/agentMode", () => ({ getAgentMode: () => mockMode }));

const guide = { type: ItemType.article, ref: { path: new Path("docs/guides/setup.md") }, getTitle: () => "Setup" };
const guides = {
	type: ItemType.category,
	ref: { path: new Path("docs/guides/_index.md") },
	getTitle: () => "Guides",
	items: [guide],
};
const root = {
	type: ItemType.category,
	ref: { path: new Path("docs/.doc-root.yaml") },
	getTitle: () => "Docs",
	items: [guides],
};
const catalog = {
	name: "docs",
	getRootCategory: () => root,
	getRootCategoryRef: () => root.ref,
	getRepositoryRelativePath: (ref: { path: Path }) => new Path(ref.path.value.replace(/^docs\//, "")),
} as never;

const render = (startNode: unknown) => renderNavigationTree({} as never, catalog, startNode as never, 3).split("\n");

describe("renderNavigationTree @properties", () => {
	beforeEach(() => {
		jest.spyOn(CatalogItemLookup, "canRead").mockReturnValue(true);
	});

	test("lists the properties document right under the catalog root in the editor", () => {
		mockMode = "full";

		expect(render(root)[1]).toBe('  статья "Свойства каталога" [@properties]');
	});

	test("does not list it under a section", () => {
		mockMode = "full";

		expect(render(guides).join("\n")).not.toContain("@properties");
	});

	test("does not list it on the docportal", () => {
		mockMode = "readOnly";

		expect(render(root).join("\n")).not.toContain("@properties");
	});
});
