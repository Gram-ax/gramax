import Card from "@components/HomePage/Card";
import Folder from "@components/HomePage/folders/Folder";
import Url from "@core-ui/ApiServices/Types/Url";
import type { CatalogLink } from "@ext/navigation/NavigationLinks";
import { type CSSProperties, useCallback } from "react";
import Link from "../../Atoms/Link";
import { useHomeGroup } from "../HomeGroupContext";
import { canNavigateHomeFolder, type HomeCatalog, type HomeFolder, type HomeItem } from "../utils/homeLayoutTypes";
import StaticWidget from "../widgets/StaticWidget";
import { useSectionPlaces } from "./useSectionPlaces";

interface StaticCardItemProps {
	item: HomeCatalog | HomeFolder;
	place: CSSProperties;
	linkByName: Record<string, CatalogLink>;
}

export const StaticCardItem = ({ item, place, linkByName }: StaticCardItemProps) => {
	const { setIsAnyCardLoading, onOpenFolder } = useHomeGroup();
	const handleCardClick = useCallback(() => setIsAnyCardLoading(true), [setIsAnyCardLoading]);

	if (item.type === "catalog")
		return (
			<div style={place}>
				<Card link={linkByName[item.name]} name={item.name} onClick={handleCardClick} />
			</div>
		);

	return canNavigateHomeFolder(item) ? (
		<Link href={Url.from({ pathname: item.href })} style={place}>
			<Folder folder={item} linkByName={linkByName} />
		</Link>
	) : (
		<div className="cursor-pointer" onClick={() => onOpenFolder?.(item)} style={place}>
			<Folder folder={item} linkByName={linkByName} />
		</div>
	);
};

interface GroupStaticItemsProps {
	items: HomeItem[];
	linkByName: Record<string, CatalogLink>;
}

const GroupStaticItems = ({ items, linkByName }: GroupStaticItemsProps) => {
	const places = useSectionPlaces(items, linkByName);

	return (
		<div className="grid group-content">
			{places.map(({ item, place }) =>
				item.type === "widget" ? (
					<StaticWidget item={item} key={`${item.type}:${item.id}`} place={place} />
				) : (
					<StaticCardItem
						item={item}
						key={item.type === "catalog" ? item.name : item.id}
						linkByName={linkByName}
						place={place}
					/>
				),
			)}
		</div>
	);
};

export default GroupStaticItems;
