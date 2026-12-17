import t from "@ext/localization/locale/translate";
import type { CatalogLink } from "@ext/navigation/NavigationLinks";
import { ContentDivider } from "@ui-kit/Divider";
import { type ComponentType, type Dispatch, Fragment, type RefObject, type SetStateAction, useMemo } from "react";
import { GROUP_ID_PREFIX } from "../dnd/ids";
import type { DropIndicator } from "../dnd/types";
import Group from "../Group";
import { type HomeGroupContextValue, HomeGroupProvider } from "../HomeGroupContext";
import { useHomepageLayoutStore } from "../store/homepageLayoutStore";
import { type HomeSection, type HomeSections, isHomeFolder, UNCATEGORIZED_ID } from "../utils/homeLayoutTypes";
import type { FavoriteCardsDndProps } from "./FavoriteCardsDnd";
import type { GeneratedGroup, SectionEditActions, SortableGroupComponent } from "./sectionTypes";
import { FAVORITES_GROUP_ID } from "./useGeneratedGroups";

interface SectionGroupsProps {
	dndSections: HomeSections;
	generatedGroups: GeneratedGroup[];
	linkByName: Record<string, CatalogLink>;
	linksOf: (section: HomeSection) => CatalogLink[];
	editMode?: boolean;
	dropIndicator?: DropIndicator;
	setPreviewFolderId: Dispatch<SetStateAction<string | null>>;
	setIsAnyCardLoading: Dispatch<SetStateAction<boolean>>;
	favoriteCards?: ComponentType<FavoriteCardsDndProps>;
	favoritesRef?: RefObject<HTMLDivElement>;
	/**
	 * Injected by the lazily loaded edit-mode layer, which owns every dnd-kit import. Absent means sections are not
	 * draggable — that is the read-only homepage, and it must stay free of the dnd-kit bundle.
	 */
	sortableGroup?: SortableGroupComponent;
}

const SectionGroups = ({
	dndSections,
	generatedGroups,
	linkByName,
	linksOf,
	editMode,
	dropIndicator,
	setPreviewFolderId,
	setIsAnyCardLoading,
	favoriteCards: FavoriteCards,
	favoritesRef,
	sortableGroup: SortableGroup,
}: SectionGroupsProps) => {
	const setGroupTitle = useHomepageLayoutStore((state) => state.setGroupTitle);
	const deleteGroup = useHomepageLayoutStore((state) => state.deleteGroup);
	const convertSectionToFolder = useHomepageLayoutStore((state) => state.convertSectionToFolder);
	const convertFolderToSection = useHomepageLayoutStore((state) => state.convertFolderToSection);
	const deleteFolder = useHomepageLayoutStore((state) => state.deleteFolder);
	const renameFolder = useHomepageLayoutStore((state) => state.renameFolder);

	const groupContext = useMemo<HomeGroupContextValue>(
		() => ({
			setIsAnyCardLoading,
			editMode,
			inDndLayer: Boolean(SortableGroup),
			linkByName,
			overTargetId: editMode ? dropIndicator?.targetId : undefined,
			onConvertFolderToSection: editMode ? convertFolderToSection : undefined,
			onDeleteFolder: editMode ? deleteFolder : undefined,
			onOpenFolder: (folder) => setPreviewFolderId(folder.id),
			onRenameFolder: editMode ? renameFolder : undefined,
		}),
		[
			setIsAnyCardLoading,
			editMode,
			SortableGroup,
			linkByName,
			dropIndicator?.targetId,
			convertFolderToSection,
			deleteFolder,
			renameFolder,
			setPreviewFolderId,
		],
	);

	const hasUncategorized = dndSections.some((section) => section.id === UNCATEGORIZED_ID && section.items.length > 0);
	const hasOtherSections = dndSections.some(
		(section) => section.id !== UNCATEGORIZED_ID && (editMode || section.items.length > 0),
	);
	const hasGroupAbove = generatedGroups.length > 0 || hasOtherSections;

	const renderGroup = (section: HomeSection) => {
		const key = section.id;
		const isUncategorized = key === UNCATEGORIZED_ID;
		const showOtherDivider = isUncategorized && hasGroupAbove && (editMode || hasUncategorized);
		const editActions: SectionEditActions | undefined =
			editMode && !isUncategorized
				? {
						convertToFolderDisabled: !section.items.some((item) => item.type === "catalog"),
						convertToFolderNeedsConfirm: section.items.some(isHomeFolder),
						onConvertToFolder: () => {
							if (!section.items.some((item) => item.type === "catalog")) return;
							convertSectionToFolder(key);
						},
						onDelete: () => deleteGroup(key),
						onTitleChange: (newTitle: string) => setGroupTitle(key, newTitle),
					}
				: undefined;
		const group = (
			<Group
				catalogLinks={linksOf(section)}
				containerKey={key}
				editActions={editActions}
				items={section.items}
				title={section.title}
			/>
		);
		const wrappedGroup =
			SortableGroup && !isUncategorized ? (
				<SortableGroup disabled={!editMode} id={`${GROUP_ID_PREFIX}${key}`} key={key} scrollKey={key}>
					{group}
				</SortableGroup>
			) : (
				<div className="scroll-mt-[52px] relative" data-group-key={key} key={key}>
					{group}
				</div>
			);
		return (
			<Fragment key={key}>
				{showOtherDivider && (
					<ContentDivider>
						<div className="text-medium text-center font-normal text-muted whitespace-nowrap">
							{t("uncategorized-title")}
						</div>
					</ContentDivider>
				)}
				{wrappedGroup}
			</Fragment>
		);
	};

	const renderedSections = editMode ? dndSections : dndSections.filter((section) => section.items.length > 0);

	const renderGeneratedGroup = ({ id, title, catalogLinks }: GeneratedGroup) => {
		switch (id) {
			case FAVORITES_GROUP_ID: {
				const content =
					editMode && FavoriteCards && favoritesRef && catalogLinks.length > 1 ? (
						<FavoriteCards catalogLinks={catalogLinks} favoritesRef={favoritesRef} />
					) : null;
				return (
					<div key={id} ref={favoritesRef}>
						<Group catalogLinks={catalogLinks} title={title}>
							{content}
						</Group>
					</div>
				);
			}
			default:
				return <Group catalogLinks={catalogLinks} key={id} title={title} />;
		}
	};

	if (generatedGroups.length === 0 && renderedSections.length === 0) return null;

	return (
		<HomeGroupProvider value={groupContext}>
			{generatedGroups.map(renderGeneratedGroup)}
			{renderedSections.map((section) => renderGroup(section))}
		</HomeGroupProvider>
	);
};

export default SectionGroups;
