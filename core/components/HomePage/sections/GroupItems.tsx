import Card from "@components/HomePage/Card";
import type { CatalogLink } from "@ext/navigation/NavigationLinks";
import { Suspense, useCallback } from "react";
import { useHomeGroup } from "../HomeGroupContext";
import type { HomeItem } from "../utils/homeLayoutTypes";
import GroupStaticItems from "./GroupStaticItems";
import { GroupDraggableItems } from "./lazyEditors";

interface GroupItemsProps {
	catalogLinks: CatalogLink[];
	containerKey?: string;
	items?: HomeItem[];
}

const GroupItems = ({ catalogLinks, containerKey, items }: GroupItemsProps) => {
	const { inDndLayer, linkByName, setIsAnyCardLoading } = useHomeGroup();
	const handleCardClick = useCallback(() => setIsAnyCardLoading(true), [setIsAnyCardLoading]);

	if (items && linkByName) {
		const staticItems = <GroupStaticItems items={items} linkByName={linkByName} />;
		if (!inDndLayer || containerKey === undefined) return staticItems;
		return (
			<Suspense fallback={staticItems}>
				<GroupDraggableItems containerKey={containerKey} items={items} linkByName={linkByName} />
			</Suspense>
		);
	}

	return (
		<div className="grid group-content">
			{catalogLinks.map((link) => (
				<Card key={link.name} link={link} name={link.name} onClick={handleCardClick} />
			))}
		</div>
	);
};

export default GroupItems;
