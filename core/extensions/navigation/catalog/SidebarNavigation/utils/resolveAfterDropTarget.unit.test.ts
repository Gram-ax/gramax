import { SIDEBAR_MENU_SUB_INDENT } from "./constants";
import { DropMode } from "./dropMode";
import { getTrailingAncestorChain, resolveAfterDropTarget } from "./resolveAfterDropTarget";

const parentMap = {
	demo: "pepsi",
	req: "demo",
	meet: "demo",
	m1: "meet",
	m2: "meet",
};

const childrenMap = {
	pepsi: ["demo"],
	demo: ["req", "meet"],
	meet: ["m1", "m2"],
};

describe("getTrailingAncestorChain", () => {
	test("walks up through ancestors while each node is the last child", () => {
		expect(getTrailingAncestorChain("m2", parentMap, childrenMap)).toEqual(["m2", "meet", "demo", "pepsi"]);
	});

	test("stops at the first node that is not the last child of its parent", () => {
		expect(getTrailingAncestorChain("m1", parentMap, childrenMap)).toEqual(["m1"]);
		expect(getTrailingAncestorChain("req", parentMap, childrenMap)).toEqual(["req"]);
	});
});

describe("resolveAfterDropTarget", () => {
	const rectLeft = 58;

	test("stays on the hovered row when pointerX is null or at/right of rectLeft", () => {
		expect(resolveAfterDropTarget({ overId: "m2", pointerX: null, rectLeft, parentMap, childrenMap })).toEqual({
			anchorId: "m2",
			parentId: "meet",
			mode: DropMode.After,
		});

		expect(resolveAfterDropTarget({ overId: "m2", pointerX: rectLeft, rectLeft, parentMap, childrenMap })).toEqual({
			anchorId: "m2",
			parentId: "meet",
			mode: DropMode.After,
		});

		expect(
			resolveAfterDropTarget({ overId: "m2", pointerX: rectLeft + 40, rectLeft, parentMap, childrenMap }),
		).toEqual({ anchorId: "m2", parentId: "meet", mode: DropMode.After });
	});

	test("steps up one ancestor per indent width to the left of rectLeft", () => {
		expect(
			resolveAfterDropTarget({ overId: "m2", pointerX: rectLeft - 1, rectLeft, parentMap, childrenMap }),
		).toEqual({
			anchorId: "meet",
			parentId: "demo",
			mode: DropMode.After,
			lineAnchorId: "m2",
			lineDepthDelta: 1,
		});

		expect(
			resolveAfterDropTarget({
				overId: "m2",
				pointerX: rectLeft - SIDEBAR_MENU_SUB_INDENT - 1,
				rectLeft,
				parentMap,
				childrenMap,
			}),
		).toEqual({
			anchorId: "demo",
			parentId: "pepsi",
			mode: DropMode.After,
			lineAnchorId: "m2",
			lineDepthDelta: 2,
		});

		expect(
			resolveAfterDropTarget({
				overId: "m2",
				pointerX: rectLeft - SIDEBAR_MENU_SUB_INDENT * 2 - 1,
				rectLeft,
				parentMap,
				childrenMap,
			}),
		).toEqual({
			anchorId: "pepsi",
			parentId: null,
			mode: DropMode.After,
			lineAnchorId: "m2",
			lineDepthDelta: 3,
		});
	});

	test("clamps at the top of the trailing chain", () => {
		expect(resolveAfterDropTarget({ overId: "m2", pointerX: 0, rectLeft, parentMap, childrenMap })).toEqual({
			anchorId: "pepsi",
			parentId: null,
			mode: DropMode.After,
			lineAnchorId: "m2",
			lineDepthDelta: 3,
		});
	});

	test("never escapes a parent when the hovered row is not its last child", () => {
		expect(resolveAfterDropTarget({ overId: "m1", pointerX: 0, rectLeft, parentMap, childrenMap })).toEqual({
			anchorId: "m1",
			parentId: "meet",
			mode: DropMode.After,
		});
	});

	test("falls back to the shallowest allowed ancestor when root is disallowed", () => {
		expect(
			resolveAfterDropTarget({
				overId: "m2",
				pointerX: 0,
				rectLeft,
				parentMap,
				childrenMap,
				isAllowed: (target) => target.parentId !== null,
			}),
		).toEqual({
			anchorId: "demo",
			parentId: "pepsi",
			mode: DropMode.After,
			lineAnchorId: "m2",
			lineDepthDelta: 2,
		});
	});
});
