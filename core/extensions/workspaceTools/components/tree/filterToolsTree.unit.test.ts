import type { ToolsTreeNode } from "../../model/types";
import { filterToolsTree } from "./filterToolsTree";

const node = (id: string, title: string, children: ToolsTreeNode[] = []): ToolsTreeNode => ({
	id,
	title,
	description: "",
	selectable: children.length === 0,
	children,
});

const tree = [
	node("legal", "Юридическое", [node("requisites", "Реквизиты"), node("disclaimer", "Дисклеймер")]),
	node("empty", "Пустой фрагмент"),
];

describe("filterToolsTree", () => {
	test("returns the tree untouched for an empty query", () => {
		expect(filterToolsTree(tree, "  ")).toBe(tree);
	});

	test("finds a tool by its description, as the catalog tab does", () => {
		const described = [{ ...node("requisites", "Реквизиты"), description: "ИНН и КПП компании" }];
		expect(filterToolsTree(described, "кпп")).toEqual(described);
	});

	test("keeps the ancestors of a matching node and drops its unmatched siblings", () => {
		expect(filterToolsTree(tree, "реквиз")).toEqual([
			node("legal", "Юридическое", [node("requisites", "Реквизиты")]),
		]);
	});

	test("keeps the whole subtree of a matching folder", () => {
		expect(filterToolsTree(tree, "ЮРИД")).toEqual([tree[0]]);
	});

	test("drops everything when nothing matches", () => {
		expect(filterToolsTree(tree, "qqqq")).toEqual([]);
	});
});
