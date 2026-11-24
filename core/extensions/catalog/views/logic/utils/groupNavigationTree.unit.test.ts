import type { Item } from "@core/FileStructue/Item/Item";
import { ItemType } from "@core/FileStructue/Item/ItemType";
import groupNavigationTree, { GROUP_PATHNAME_PREFIX } from "@ext/catalog/views/logic/utils/groupNavigationTree";
import t from "@ext/localization/locale/translate";
import type { NavTreeMetadata } from "@ext/navigation/catalog/main/logic/Navigation";
import { isGroupNode } from "@ext/navigation/catalog/SidebarNavigation/utils/isGroupNode";
import type { CategoryLink, ItemLink } from "@ext/navigation/NavigationLinks";
import { type Property, PropertyTypes, type PropertyValue } from "@ext/properties/models";

const catalogProps = new Map<string, Property>([
	["status", { id: "status", name: "Status", type: PropertyTypes.enum, values: ["wip", "done"] } as Property],
	["team", { id: "team", name: "Team", type: PropertyTypes.enum, values: ["front"] } as Property],
]);

const article = (pathname: string): ItemLink =>
	({
		pathname,
		title: pathname,
		fileName: pathname,
		icon: null,
		type: ItemType.article,
		ref: { path: `${pathname}.md`, storageId: "" },
		isCurrentLink: false,
		query: {},
	}) as ItemLink;

const category = (pathname: string, items: ItemLink[]): CategoryLink =>
	({ ...article(pathname), type: ItemType.category, items, isExpanded: false, existContent: true }) as CategoryLink;

const metadataOf = (entries: Record<string, PropertyValue[]>): NavTreeMetadata =>
	Object.fromEntries(
		Object.entries(entries).map(([pathname, properties]) => [
			pathname,
			{ deref: () => ({ props: { properties } }) } as WeakRef<Item>,
		]),
	);

describe("groupNavigationTree", () => {
	it("returns the tree untouched for the default grouping", () => {
		const tree = [category("guide", [article("guide/install")])];

		expect(groupNavigationTree(tree, {}, ["hierarchy"], catalogProps)).toBe(tree);
	});

	it("flattens the folder hierarchy into property groups", () => {
		const tree = [category("guide", [article("guide/install"), article("guide/rates")])];
		const metadata = metadataOf({
			guide: [],
			"guide/install": [{ id: "status", value: ["wip"] }],
			"guide/rates": [{ id: "status", value: ["done"] }],
		});

		const grouped = groupNavigationTree(tree, metadata, ["status"], catalogProps) as CategoryLink[];

		expect(grouped.map((group) => group.title)).toEqual(["wip", "done", t("properties.empty")]);
		expect(grouped[0].items.map((item) => item.pathname)).toEqual(["guide/install"]);
		expect(grouped[1].items.map((item) => item.pathname)).toEqual(["guide/rates"]);
		expect(grouped[2].items.map((item) => item.pathname)).toEqual(["guide"]);
	});

	it("marks a group node so the tree can tell it from a folder", () => {
		const tree = [article("install")];
		const metadata = metadataOf({ install: [{ id: "status", value: ["wip"] }] });

		const [group] = groupNavigationTree(tree, metadata, ["status"], catalogProps) as CategoryLink[];

		expect(isGroupNode(group)).toBe(true);
		expect(group.pathname).toBe(`${GROUP_PATHNAME_PREFIX}wip`);
	});

	it("carries the whole group path on a nested level", () => {
		const tree = [article("install")];
		const metadata = metadataOf({
			install: [
				{ id: "status", value: ["wip"] },
				{ id: "team", value: ["front"] },
			],
		});

		const [outer] = groupNavigationTree(tree, metadata, ["status", "team"], catalogProps) as CategoryLink[];
		const [inner] = outer.items as CategoryLink[];

		expect(outer.pathname).toBe(`${GROUP_PATHNAME_PREFIX}wip`);
		expect(inner.pathname).toBe(`${GROUP_PATHNAME_PREFIX}wip/front`);
		expect(inner.items.map((item) => item.pathname)).toEqual(["install"]);
	});

	it("keeps a folder as a navigable entry without its children", () => {
		const tree = [category("guide", [article("guide/install")])];
		const metadata = metadataOf({ guide: [{ id: "status", value: ["wip"] }], "guide/install": [] });

		const [group] = groupNavigationTree(tree, metadata, ["status"], catalogProps) as CategoryLink[];
		const folder = group.items.find((item) => item.pathname === "guide") as CategoryLink;

		expect(folder.items).toEqual([]);
	});

	it("falls back to the folder tree when every grouping property is gone from the catalog", () => {
		const tree = [category("guide", [article("guide/install")])];
		const metadata = metadataOf({ guide: [], "guide/install": [] });

		expect(groupNavigationTree(tree, metadata, ["gone"], catalogProps)).toBe(tree);
	});

	it("carries the property id of every level next to its value", () => {
		const tree = [article("install")];
		const metadata = metadataOf({
			install: [
				{ id: "status", value: ["wip"] },
				{ id: "team", value: ["front"] },
			],
		});

		const [outer] = groupNavigationTree(tree, metadata, ["gone", "status", "team"], catalogProps) as CategoryLink[];
		const [inner] = outer.items as CategoryLink[];

		expect(outer.options?.grouping).toEqual([{ id: "status", values: ["wip"] }]);
		expect(inner.options?.grouping).toEqual([
			{ id: "status", values: ["wip"] },
			{ id: "team", values: ["front"] },
		]);
	});

	it("drops a groupBy level whose property no longer exists in the catalog", () => {
		const tree = [article("install")];
		const metadata = metadataOf({ install: [{ id: "status", value: ["wip"] }] });

		const grouped = groupNavigationTree(tree, metadata, ["gone", "status"], catalogProps) as CategoryLink[];

		expect(grouped.map((group) => group.title)).toEqual(["wip"]);
		expect(grouped[0].items.map((item) => item.pathname)).toEqual(["install"]);
	});

	it("survives an article whose metadata entry was collected", () => {
		const tree = [article("install")];
		const metadata = { install: { deref: () => undefined } as WeakRef<Item> };

		const grouped = groupNavigationTree(tree, metadata, ["status"], catalogProps) as CategoryLink[];

		expect(grouped).toHaveLength(1);
		expect(grouped[0].items.map((item) => item.pathname)).toEqual(["install"]);
	});

	it("puts a multi-value article under every value it carries", () => {
		const manyProps = new Map<string, Property>([
			["team", { id: "team", name: "Team", type: PropertyTypes.many, values: ["front", "back"] } as Property],
		]);
		const tree = [article("install")];
		const metadata = metadataOf({ install: [{ id: "team", value: ["front", "back"] }] });

		const groups = groupNavigationTree(tree, metadata, ["team"], manyProps) as CategoryLink[];

		expect(groups.map((group) => group.title)).toEqual(["front", "back"]);
		expect(groups[0].options?.grouping).toEqual([{ id: "team", values: ["front"] }]);
		expect(groups[1].options?.grouping).toEqual([{ id: "team", values: ["back"] }]);
		expect(groups.flatMap((group) => group.items.map((item) => item.pathname))).toEqual(["install", "install"]);
		expect(groups.flatMap((group) => group.items.map((item) => item.treeId))).toEqual([
			"#group/front/install.md",
			"#group/back/install.md",
		]);
		expect(groups.flatMap((group) => group.items.map((item) => item.ref.path))).toEqual([
			"install.md",
			"install.md",
		]);
	});

	it("marks only the first occurrence of the open article as current", () => {
		const manyProps = new Map<string, Property>([
			["team", { id: "team", name: "Team", type: PropertyTypes.many, values: ["front", "back"] } as Property],
		]);
		const current = { ...article("install"), isCurrentLink: true };
		const metadata = metadataOf({ install: [{ id: "team", value: ["front", "back"] }] });

		const groups = groupNavigationTree([current], metadata, ["team"], manyProps) as CategoryLink[];

		expect(groups.flatMap((group) => group.items.map((item) => item.isCurrentLink))).toEqual([true, false]);
	});
});
