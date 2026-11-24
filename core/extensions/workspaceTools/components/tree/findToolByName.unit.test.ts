import type { ToolsTreeNode } from "../../model/types";
import { findToolByName } from "./findToolByName";

const node = (id: string, title: string, patch: Partial<ToolsTreeNode> = {}): ToolsTreeNode => ({
	id,
	title,
	description: "",
	selectable: true,
	children: [],
	...patch,
});

const TREE = [
	node("note", "Style"),
	node("releases", "Releases", { selectable: false, children: [node("style", "Release note")] }),
	node("draft", "Draft", { selectable: false }),
];

describe("a workspace tool found by the name the agent gave it", () => {
	test("is the one with that title, deep in a section too", () => {
		expect(findToolByName(TREE, "Release note")?.id).toBe("style");
	});

	test("is found by its title before another tool's file name", () => {
		expect(findToolByName(TREE, "Style")?.id).toBe("note");
	});

	test("is found by its file name when no tool has that title", () => {
		expect(findToolByName(TREE, "style")?.title).toBe("Release note");
	});

	test("is never a section or an empty article, which the agent does not see", () => {
		expect(findToolByName(TREE, "Releases")).toBeUndefined();
		expect(findToolByName(TREE, "Draft")).toBeUndefined();
	});
});
