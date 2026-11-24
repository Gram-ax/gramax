import { toClientCatalogBehavior } from "@core/FileStructue/Catalog/CatalogBehavior";
import { ItemType } from "@core/FileStructue/Item/ItemType";
import type { ItemLink } from "@ext/navigation/NavigationLinks";
import { act, render, renderHook } from "@testing-library/react";
import { createElement } from "react";
import { AddRootArticleRow } from "../../components/edit/AddRootArticleRow";
import { navigationTreeStore } from "../../store/navigationTreeStore";
import { DropMode } from "../../utils/dropMode";
import { lastSlotId } from "../../utils/groupSlotId";
import { useInsertionLineState } from "../useInsertionLineState";
import { useItemDndState } from "../useItemDndState";
import { link, resetNavigationTreeStore, seedTree } from "./navigationTreeStoreTestUtils";

jest.mock("@ext/localization/locale/translate", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: (key: string) => key,
}));

const lockedGroups = toClientCatalogBehavior({ readOnlyTopCategories: true, noRootArticles: true });

const article = (path: string): ItemLink => ({ ...link(path), type: ItemType.article });
const group = (path: string, items: ItemLink[]): ItemLink => ({ ...link(path, items), type: ItemType.category });

beforeEach(() => {
	resetNavigationTreeStore();
	seedTree([
		group("fragments", [
			article("fragments/a"),
			article("fragments/b"),
			group("fragments/sub", [article("fragments/sub/x")]),
		]),
		group("templates", [article("templates/t")]),
		article("readme"),
	]);
});

const behave = (behavior = lockedGroups) => act(() => navigationTreeStore.getState().setCatalogBehavior(behavior));

describe("A catalog whose top-level categories are read-only", () => {
	test("keeps its groups from being dragged, but not their articles", () => {
		behave();

		expect(renderHook(() => useItemDndState("fragments")).result.current).toMatchObject({
			isUndraggable: true,
			isDragLocked: false,
		});
		expect(renderHook(() => useItemDndState("fragments/a")).result.current.isUndraggable).toBe(false);
	});

	test("keeps an article at the top level draggable", () => {
		behave();

		expect(renderHook(() => useItemDndState("readme")).result.current.isUndraggable).toBe(false);
	});

	test("takes no drop into an article at the top level, which would become a locked group", () => {
		behave(toClientCatalogBehavior({ readOnlyTopCategories: true }));
		const { setDragging, setDragTarget } = navigationTreeStore.getState();
		act(() => setDragging("fragments/a"));

		act(() => setDragTarget({ anchorId: "readme", parentId: null, mode: DropMode.Into }));
		expect(navigationTreeStore.getState().dragTarget).toBeNull();

		act(() => setDragTarget({ anchorId: "fragments/a", parentId: null, mode: DropMode.Into }));
		expect(navigationTreeStore.getState().dragTarget?.anchorId).toBe("fragments/a");
	});

	test("drags as usual without the flag", () => {
		behave(toClientCatalogBehavior({}));

		expect(renderHook(() => useItemDndState("fragments")).result.current.isUndraggable).toBe(false);
	});
});

describe("A catalog with no articles at its root", () => {
	test("takes no drop at the root level", () => {
		behave();
		const { setDragging, setDragTarget } = navigationTreeStore.getState();
		act(() => setDragging("fragments/a"));

		for (const mode of [DropMode.Before, DropMode.After]) {
			act(() => setDragTarget({ anchorId: "templates", parentId: null, mode }));
			expect(navigationTreeStore.getState().dragTarget).toBeNull();
		}
		act(() => setDragTarget({ anchorId: lastSlotId("templates"), parentId: null, mode: DropMode.LastRoot }));
		expect(navigationTreeStore.getState().dragTarget).toBeNull();
	});

	test("still takes a drop into a group and between its articles", () => {
		behave();
		const { setDragging, setDragTarget } = navigationTreeStore.getState();
		act(() => setDragging("fragments/a"));

		act(() => setDragTarget({ anchorId: "templates", parentId: null, mode: DropMode.Into }));
		expect(navigationTreeStore.getState().dragTarget?.anchorId).toBe("templates");

		act(() => setDragging("fragments/sub"));
		act(() => setDragTarget({ anchorId: "templates", parentId: null, mode: DropMode.Into }));
		expect(navigationTreeStore.getState().dragTarget?.anchorId).toBe("templates");

		act(() => setDragTarget({ anchorId: "fragments/a", parentId: "fragments", mode: DropMode.After }));
		expect(navigationTreeStore.getState().dragTarget?.anchorId).toBe("fragments/a");
	});

	test("offers no insertion line at the root level", () => {
		behave();

		const { result } = renderHook(() => useInsertionLineState("templates/t", 2, false, false));

		expect(result.current.minDepth).toBe(2);
		expect(result.current.maxDepth).toBe(3);
	});

	test("hides the row that adds a root article", () => {
		behave();
		const { container } = render(createElement(AddRootArticleRow));

		expect(container.querySelector("button")).toBeNull();
	});
});

describe("Dropping at the top level", () => {
	const dropAt = (draggedId: string, anchorId: string) => {
		const { setDragging, setDragTarget } = navigationTreeStore.getState();
		act(() => setDragging(draggedId));
		act(() => setDragTarget({ anchorId, parentId: null, mode: DropMode.Before }));
		return navigationTreeStore.getState().dragTarget;
	};

	test("reorders what is already there, but adds nothing new, without root articles", () => {
		behave(toClientCatalogBehavior({ noRootArticles: true }));

		expect(dropAt("templates", "fragments")?.anchorId).toBe("fragments");
		expect(dropAt("fragments/a", "templates")).toBeNull();
	});

	test("takes an article but no new group when the groups are read-only", () => {
		behave(toClientCatalogBehavior({ readOnlyTopCategories: true }));

		expect(dropAt("fragments/a", "templates")?.anchorId).toBe("templates");
		expect(dropAt("fragments/sub", "templates")).toBeNull();
	});
});

describe("A top-level article of a catalog with read-only groups", () => {
	test("offers no insertion line one level in", () => {
		behave(toClientCatalogBehavior({ readOnlyTopCategories: true }));

		expect(renderHook(() => useInsertionLineState("readme", 1, false, false)).result.current.maxDepth).toBe(1);
		expect(renderHook(() => useInsertionLineState("fragments/b", 2, false, false)).result.current.maxDepth).toBe(3);
	});
});
