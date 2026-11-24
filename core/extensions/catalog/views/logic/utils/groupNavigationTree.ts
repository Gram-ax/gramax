import { ItemType } from "@core/FileStructue/Item/ItemType";
import { isHierarchyGrouping } from "@ext/catalog/views/logic/utils/resolveGroupBy";
import type { NavTreeMetadata } from "@ext/navigation/catalog/main/logic/Navigation";
import type { CategoryLink, ItemLink, NavigationGroupLevel } from "@ext/navigation/NavigationLinks";
import getGroupTitle from "@ext/properties/logic/grouping/getGroupTitle";
import groupArticles, { type ArticleGroup } from "@ext/properties/logic/grouping/groupArticles";
import type { Property, PropertyID, PropertyValue } from "@ext/properties/models";

export const GROUP_PATHNAME_PREFIX = "#group/";

interface GroupedEntry {
	link: ItemLink;
	properties: PropertyValue[];
}

const withoutChildren = (link: ItemLink): ItemLink => {
	if (link.type !== ItemType.category) return link;
	const category: CategoryLink = { ...(link as CategoryLink), items: [], isExpanded: false };
	return category;
};

const flatten = (tree: ItemLink[], metadata: NavTreeMetadata): GroupedEntry[] =>
	tree.flatMap((link) => {
		const entry: GroupedEntry = {
			link: withoutChildren(link),
			properties: metadata[link.pathname]?.deref()?.props?.properties ?? [],
		};
		if (link.type !== ItemType.category) return [entry];
		return [entry, ...flatten((link as CategoryLink).items, metadata)];
	});

const toGroupLink = (
	group: ArticleGroup<GroupedEntry>,
	groupPath: (string | null)[],
	grouping: NavigationGroupLevel[],
	catalogProps: Map<PropertyID, Property>,
	items: ItemLink[],
): CategoryLink => ({
	pathname: GROUP_PATHNAME_PREFIX + groupPath.join("/"),
	ref: { path: GROUP_PATHNAME_PREFIX + groupPath.join("/"), storageId: "" },
	title: getGroupTitle({ group: group.group, groupBy: group.groupBy, articles: [] }, catalogProps),
	fileName: "",
	icon: null,
	type: ItemType.category,
	isCurrentLink: false,
	query: {},
	items,
	isExpanded: true,
	existContent: false,
	options: { grouping },
});

const toLinks = (
	groups: ArticleGroup<GroupedEntry>[],
	parentPath: (string | null)[],
	parentGrouping: NavigationGroupLevel[],
	catalogProps: Map<PropertyID, Property>,
	claimedCurrent: Set<string>,
): ItemLink[] =>
	groups.flatMap((group) => {
		if (!group.group.length) {
			const prefix = GROUP_PATHNAME_PREFIX + parentPath.join("/");
			return group.articles.map((entry): ItemLink => {
				const path = entry.link.ref.path;
				// Only one occurrence may be current, or the tree selects and scrolls to the last of them.
				const isCurrentLink = entry.link.isCurrentLink && !claimedCurrent.has(path);
				if (isCurrentLink) claimedCurrent.add(path);

				return { ...entry.link, treeId: `${prefix}/${path}`, isCurrentLink };
			});
		}

		const groupPath = [...parentPath, group.group[0]];
		const grouping = [...parentGrouping, { id: group.groupBy, values: group.groupValues ?? [] }];
		const items = toLinks(group.subgroups ?? [], groupPath, grouping, catalogProps, claimedCurrent);
		return [toGroupLink(group, groupPath, grouping, catalogProps, items)];
	});

const groupNavigationTree = (
	tree: ItemLink[],
	metadata: NavTreeMetadata,
	groupBy: PropertyID[],
	catalogProps: Map<PropertyID, Property>,
): ItemLink[] => {
	const levels = groupBy.filter((id) => catalogProps.has(id));
	if (isHierarchyGrouping(groupBy) || !levels.length) return tree;

	const groups = groupArticles(flatten(tree, metadata), levels, catalogProps);
	return toLinks(groups, [], [], catalogProps, new Set());
};

export default groupNavigationTree;
