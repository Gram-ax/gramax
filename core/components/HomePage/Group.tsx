import type { CatalogLink } from "@ext/navigation/NavigationLinks";
import type { ReactNode } from "react";
import GroupHeader from "./sections/GroupHeader";
import GroupItems from "./sections/GroupItems";
import type { SectionEditActions } from "./sections/sectionTypes";
import type { HomeItem } from "./utils/homeLayoutTypes";

interface GroupProps {
	catalogLinks: CatalogLink[];
	children?: ReactNode;
	title?: string;
	containerKey?: string;
	items?: HomeItem[];
	editActions?: SectionEditActions;
}

const Group = ({ title, catalogLinks, children, containerKey, items, editActions }: GroupProps) => {
	// the uncategorized section has neither a title nor anything to do with itself: its label is the divider above it
	const hasHeader = Boolean(title || editActions);

	return (
		<div className="flex flex-col gap-6">
			{hasHeader && <GroupHeader editActions={editActions} title={title} />}
			<div className="flex flex-col group-container">
				{children ?? <GroupItems catalogLinks={catalogLinks} containerKey={containerKey} items={items} />}
			</div>
		</div>
	);
};

export default Group;
