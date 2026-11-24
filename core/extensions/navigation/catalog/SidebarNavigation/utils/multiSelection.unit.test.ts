import { orderByTree, pruneToTopmost, rangeSelection, toggleSelection } from "./multiSelection";

describe("toggleSelection", () => {
	it("starts a selection with the open article and the clicked row", () =>
		expect([...toggleSelection(new Set(), "open", "b")]).toEqual(["open", "b"]));
	it("keeps the selection empty when the open article itself is clicked", () =>
		expect(toggleSelection(new Set(), "open", "open").size).toBe(0));
	it("removes a selected row", () =>
		expect([...toggleSelection(new Set(["open", "b"]), "open", "b")]).toEqual(["open"]));
});

describe("rangeSelection", () => {
	it("selects visible rows between anchor and target inclusive, both directions", () => {
		expect([...rangeSelection(["a", "b", "c", "d"], "b", "d")]).toEqual(["b", "c", "d"]);
		expect([...rangeSelection(["a", "b", "c", "d"], "d", "b")]).toEqual(["b", "c", "d"]);
	});
	it("selects only the target when the anchor is not visible", () =>
		expect([...rangeSelection(["a", "b"], "hidden", "b")]).toEqual(["b"]));
});

describe("orderByTree", () => {
	it("orders by the whole tree, collapsed sections included", () => {
		const childrenMap = { s1: ["a", "b"], s2: ["c"] };
		expect(orderByTree(new Set(["c", "b", "a"]), ["s1", "s2"], childrenMap)).toEqual(["a", "b", "c"]);
	});
});

describe("pruneToTopmost", () => {
	it("drops rows whose ancestor is also dragged", () =>
		expect(pruneToTopmost(["s1", "a", "c"], { a: "s1", c: "s2" })).toEqual(["s1", "c"]));
});
