import { parseToolsFile } from "../logic/toolsPaths";
import { isSameToolsRepository, parseToolsRepository } from "../logic/toolsRepository";

describe("The tools repository path from the workspace config", () => {
	test.each([
		[
			"gramax-test/workspace-tools",
			{ path: "gramax-test/workspace-tools", group: "gramax-test", name: "workspace-tools" },
		],
		["org/ws/workspace-tools", { path: "org/ws/workspace-tools", group: "org/ws", name: "workspace-tools" }],
		[" /org/ws/tools.git/ ", { path: "org/ws/tools", group: "org/ws", name: "tools" }],
	])("reads %p", (value, expected) => {
		expect(parseToolsRepository(value)).toEqual(expected);
	});

	test.each([
		undefined,
		null,
		42,
		"",
		"   ",
		"org//tools",
		"org/../tools",
		"org/./tools",
		"org/to ols",
		"org\\tools",
		"docs",
		" /tools.git/ ",
	])("names no repository for %p", (value) => {
		expect(parseToolsRepository(value)).toBeNull();
	});

	test("is the same repository whatever the case, and no repository equals no repository", () => {
		expect(isSameToolsRepository(parseToolsRepository("Org/Tools"), parseToolsRepository("org/tools"))).toBe(true);
		expect(isSameToolsRepository(parseToolsRepository("org/tools"), parseToolsRepository("org/other"))).toBe(false);
		expect(isSameToolsRepository(null, parseToolsRepository("org/tools"))).toBe(false);
		expect(isSameToolsRepository(null, null)).toBe(true);
	});
});

describe("A file of the tools repository", () => {
	test.each([
		["fragments/req.md", { type: "fragment", id: "req", parentId: null, isFolder: false }],
		["fragments/legal/_index.md", { type: "fragment", id: "legal", parentId: null, isFolder: true }],
		["fragments/legal/req.md", { type: "fragment", id: "req", parentId: "legal", isFolder: false }],
		["templates/a/b/_index.md", { type: "template", id: "b", parentId: "a", isFolder: true }],
	])("%p is a tool", (path, expected) => {
		expect(parseToolsFile(path)).toEqual(expected);
	});

	test.each(["fragments/_index.md", "fragments/legal/pic.png", ".doc-root.yaml", "notes/x.md", "x.md"])(
		"%p is no tool",
		(path) => {
			expect(parseToolsFile(path)).toBeNull();
		},
	);
});
