import { DndContext } from "@dnd-kit/core";
import { SortableContext, verticalListSortingStrategy } from "@dnd-kit/sortable";
import type { CatalogLink } from "@ext/navigation/NavigationLinks";
import { type Dispatch, type SetStateAction, useMemo, useRef } from "react";
import { GROUP_ID_PREFIX } from "../dnd/ids";
import MeasureDropTargetsOnReflow from "../dnd/MeasureDropTargetsOnReflow";
import { useHomepageDnd } from "../dnd/useHomepageDnd";
import type { HomeSection, HomeSections } from "../utils/homeLayoutTypes";
import { UNCATEGORIZED_ID } from "../utils/homeLayoutTypes";
import FavoriteCardsDnd from "./FavoriteCardsDnd";
import SectionGroups from "./SectionGroups";
import SectionOverlay from "./SectionOverlay";
import SortableGroup from "./SortableGroup";
import type { GeneratedGroup } from "./sectionTypes";

export interface SectionsDndProps {
	editMode: boolean;
	sections: HomeSections;
	generatedGroups: GeneratedGroup[];
	linkByName: Record<string, CatalogLink>;
	linksOf: (section: HomeSection) => CatalogLink[];
	setPreviewFolderId: Dispatch<SetStateAction<string | null>>;
	setIsAnyCardLoading: Dispatch<SetStateAction<boolean>>;
}

const SectionsDnd = ({
	editMode,
	sections,
	generatedGroups,
	linkByName,
	linksOf,
	setPreviewFolderId,
	setIsAnyCardLoading,
}: SectionsDndProps) => {
	const favoritesRef = useRef<HTMLDivElement>(null);
	const {
		dndOptions,
		collisionDetection,
		dndSections,
		activeDrag,
		dropIndicator,
		onDragStart,
		onDragMove,
		onDragOver,
		onDragEnd,
		onDragCancel,
	} = useHomepageDnd(sections, linkByName, favoritesRef);

	const sortableSectionIds = useMemo(
		() =>
			dndSections
				.filter((section) => section.id !== UNCATEGORIZED_ID)
				.map((section) => `${GROUP_ID_PREFIX}${section.id}`),
		[dndSections],
	);

	return (
		<DndContext
			{...dndOptions}
			collisionDetection={collisionDetection}
			onDragCancel={onDragCancel}
			onDragEnd={onDragEnd}
			onDragMove={onDragMove}
			onDragOver={onDragOver}
			onDragStart={onDragStart}
		>
			<MeasureDropTargetsOnReflow layout={dndSections} />
			<SortableContext items={sortableSectionIds} strategy={verticalListSortingStrategy}>
				<SectionGroups
					dndSections={dndSections}
					dropIndicator={dropIndicator}
					editMode={editMode}
					favoriteCards={FavoriteCardsDnd}
					favoritesRef={favoritesRef}
					generatedGroups={generatedGroups}
					linkByName={linkByName}
					linksOf={linksOf}
					setIsAnyCardLoading={setIsAnyCardLoading}
					setPreviewFolderId={setPreviewFolderId}
					sortableGroup={SortableGroup}
				/>
			</SortableContext>
			<SectionOverlay activeDrag={activeDrag} dndSections={dndSections} linkByName={linkByName} />
		</DndContext>
	);
};

export default SectionsDnd;
