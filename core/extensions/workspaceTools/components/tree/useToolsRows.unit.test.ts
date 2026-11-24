import { act, renderHook } from "@testing-library/react";
import type { ToolsTreeNode } from "../../model/types";
import { useToolsExpansionStore, useToolsRows } from "./useToolsRows";

const tool = (id: string, title: string): ToolsTreeNode => ({
	id,
	title,
	description: "",
	selectable: true,
	children: [],
});

const folder = (id: string, title: string, children: ToolsTreeNode[]): ToolsTreeNode => ({
	id,
	title,
	description: "",
	selectable: false,
	children,
});

/** An id is a file name, so `intro` and `text` repeat in both branches; a title names the place. */
const branches = [
	folder("a", "a", [folder("intro", "a/intro", [tool("text", "a/intro/text")])]),
	folder("b", "b", [folder("intro", "b/intro", [tool("text", "b/intro/text")])]),
];

/** Tools of a folder whose own file was deleted move up, next to whatever bears their names there. */
const siblings = [
	folder("x", "first", [tool("t", "first/t")]),
	folder("x", "second", [tool("t", "second/t")]),
	tool("x", "third"),
];

const rowsOf = (nodes: ToolsTreeNode[], query = "") => {
	const { result } = renderHook(() => useToolsRows("fragment", nodes, query));
	const toggle = (...titles: string[]) => {
		for (const title of titles)
			act(() => result.current.toggle(result.current.rows.find((row) => row.node.title === title)));
	};
	const outline = () =>
		result.current.rows.map(({ node, expanded }) =>
			expanded === null ? node.title : `${node.title}: ${expanded ? "open" : "closed"}`,
		);
	const keys = () => result.current.rows.map((row) => row.key);
	return { toggle, outline, keys };
};

beforeEach(() => act(() => useToolsExpansionStore.setState({ opened: { fragment: {}, template: {}, skill: {} } })));

describe("folders with one file name in different branches", () => {
	test("open one at a time", () => {
		const { toggle, outline } = rowsOf(branches);

		toggle("a", "b", "a/intro");

		expect(outline()).toEqual(["a: open", "a/intro: open", "a/intro/text", "b: open", "b/intro: closed"]);
	});

	test("stay open when the folder above the other one closes", () => {
		const { toggle, outline } = rowsOf(branches);

		toggle("a", "b", "b/intro", "a");

		expect(outline()).toEqual(["a: closed", "b: open", "b/intro: open", "b/intro/text"]);
	});

	test("are closed again once the folder above them was closed", () => {
		const { toggle, outline } = rowsOf(branches);

		toggle("a", "a/intro", "a", "a");

		expect(outline()).toEqual(["a: open", "a/intro: closed", "b: closed"]);
	});
});

describe("folders with one file name side by side", () => {
	test("open one at a time", () => {
		const { toggle, outline } = rowsOf(siblings);

		toggle("first");

		expect(outline()).toEqual(["first: open", "first/t", "second: closed", "third"]);
	});

	test("stay open when the other one closes", () => {
		const { toggle, outline } = rowsOf(siblings);

		toggle("second", "first", "first");

		expect(outline()).toEqual(["first: closed", "second: open", "second/t", "third"]);
	});
});

describe("the key of a row", () => {
	const paths = ["/a", "/a/intro", "/a/intro/text", "/b", "/b/intro", "/b/intro/text"];

	test("is its path from the root, so rows with one file name differ", () => {
		const { toggle, keys } = rowsOf(branches);

		toggle("a", "a/intro", "b", "b/intro");

		expect(keys()).toEqual(paths);
	});

	test("is the same in a search, which lists every match at once", () => {
		expect(rowsOf(branches, "text").keys()).toEqual(paths);
	});

	test("differs among siblings with one file name, whatever the others are called", () => {
		const { toggle, keys } = rowsOf([...siblings, tool("x:1", "fourth")]);

		toggle("first", "second");

		expect(keys()).toHaveLength(6);
		expect(new Set(keys()).size).toBe(6);
	});

	test("is what the store keeps a folder's state under, dropping what lies inside a closed one", () => {
		const { toggle } = rowsOf(branches);
		const opened = () => useToolsExpansionStore.getState().opened;

		toggle("a", "a/intro", "b", "b/intro");
		expect(opened()).toEqual({
			fragment: { "/a": true, "/a/intro": true, "/b": true, "/b/intro": true },
			template: {},
			skill: {},
		});

		toggle("a");
		expect(opened()).toEqual({
			fragment: { "/a": false, "/b": true, "/b/intro": true },
			template: {},
			skill: {},
		});
	});
});
