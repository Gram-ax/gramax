import Card from "@components/HomePage/Card";
import Folder, { type FolderMenuAction } from "@components/HomePage/folders/Folder";
import Url from "@core-ui/ApiServices/Types/Url";
import t from "@ext/localization/locale/translate";
import type { CatalogLink } from "@ext/navigation/NavigationLinks";
import { type CSSProperties, type Dispatch, type SetStateAction, useCallback, useMemo, useRef, useState } from "react";
import { tv } from "tailwind-variants";
import Link from "../../Atoms/Link";
import { homepageDeleteConfirmation } from "../confirmations";
import { cardId, folderId } from "../dnd/ids";
import { useHomeItemDrag } from "../dnd/useHomeItemDrag";
import { useHomeGroup } from "../HomeGroupContext";
import { CARD_SIZE } from "../utils/gridSize";
import { canNavigateHomeFolder, type HomeFolder, type HomeItem, isDrawnItem } from "../utils/homeLayoutTypes";
import DraggableWidget from "../widgets/DraggableWidget";
import { useGridReflowAnimation } from "../widgets/useGridReflowAnimation";
import { StaticCardItem } from "./GroupStaticItems";
import { useSectionPlaces } from "./useSectionPlaces";

const ontoTarget = "border-dashed border-muted bg-alpha-high-90";
// hoisted so the memoized `Folder` does not see a new style object on every drag frame
const NO_POINTER_EVENTS: CSSProperties = { pointerEvents: "none" };
const EMPTY_SECTION_PLACE: CSSProperties = { gridColumn: "1 / -1", gridRow: `span ${CARD_SIZE.h}` };

const draggableCardStyles = tv({
	slots: {
		wrapper: "",
		inner: "rounded-xl",
		card: "",
	},
	variants: {
		editMode: {
			true: { wrapper: "touch-none" },
		},
		isDragging: {
			true: { wrapper: "!cursor-grabbing", card: "!cursor-grabbing" },
			false: { wrapper: "!cursor-grab", card: "!cursor-grab" },
		},
		isOverTarget: {
			true: { inner: ontoTarget, card: ontoTarget },
		},
	},
});

const draggableFolderStyles = tv({
	slots: {
		wrapper: "",
		card: "",
	},
	variants: {
		draggable: {
			true: { wrapper: "touch-none" },
		},
		isDragging: { true: {}, false: {} },
		isOverTarget: {
			true: { card: ontoTarget },
		},
	},
	// a folder only shows grab cursors while it is actually draggable
	compoundVariants: [
		{ draggable: true, isDragging: true, class: { wrapper: "!cursor-grabbing", card: "!cursor-grabbing" } },
		{ draggable: true, isDragging: false, class: { wrapper: "!cursor-grab", card: "!cursor-grab" } },
	],
});

interface DraggableCardProps {
	link: CatalogLink;
	place: CSSProperties;
	setIsAnyCardLoading: Dispatch<SetStateAction<boolean>>;
	editMode?: boolean;
	overTargetId?: string;
}

const DraggableCard = ({ link, place, setIsAnyCardLoading, editMode, overTargetId }: DraggableCardProps) => {
	const { attributes, listeners, setNodeRef, isDragging } = useHomeItemDrag(cardId(link.name), {
		isMergeTarget: true,
	});
	const { wrapper, inner, card } = draggableCardStyles({
		editMode,
		isDragging,
		isOverTarget: overTargetId === link.name,
	});
	// identity-stable so the memoized `Card` survives a drag frame untouched
	const handleClick = useCallback(() => {
		if (!editMode) setIsAnyCardLoading(true);
	}, [editMode, setIsAnyCardLoading]);
	return (
		<div
			className={wrapper()}
			ref={setNodeRef}
			style={{ ...place, opacity: isDragging ? 0.35 : 1 }}
			{...attributes}
			{...listeners}
			onDragStartCapture={(e) => e.preventDefault()}
		>
			<div className={inner()} style={editMode ? NO_POINTER_EVENTS : undefined}>
				<Card className={card()} link={link} name={link.name} onClick={handleClick} />
			</div>
		</div>
	);
};

interface DraggableFolderCardProps {
	folder: HomeFolder;
	place: CSSProperties;
	linkByName: Record<string, CatalogLink>;
	editMode?: boolean;
	overTargetId?: string;
}

const DraggableFolderCard = ({ folder, place, linkByName, editMode, overTargetId }: DraggableFolderCardProps) => {
	// bound here rather than in the parent's `map`: a callback built per item in a loop can never be memoized
	const { onConvertFolderToSection, onDeleteFolder, onOpenFolder, onRenameFolder } = useHomeGroup();
	const [isRenaming, setIsRenaming] = useState(false);
	const draggable = Boolean(editMode) && !isRenaming;
	const { attributes, listeners, setNodeRef, isDragging } = useHomeItemDrag(folderId(folder.id), {
		isMergeTarget: true,
		disabled: !draggable,
	});
	const menuActions = useMemo(() => {
		if (!editMode) return [];
		const actions: (FolderMenuAction | false)[] = [
			onRenameFolder && { key: "rename", label: t("rename"), onClick: () => setIsRenaming(true) },
			onConvertFolderToSection && {
				key: "convert",
				label: t("convert-to-section"),
				onClick: () => onConvertFolderToSection(folder.id),
			},
			onDeleteFolder && {
				key: "delete",
				label: t("delete"),
				onClick: () => onDeleteFolder(folder.id),
				confirmation: homepageDeleteConfirmation("folder"),
				type: "danger",
			},
		];
		return actions.filter((action): action is FolderMenuAction => Boolean(action));
	}, [editMode, folder.id, onRenameFolder, onConvertFolderToSection, onDeleteFolder]);
	const handleTitleChange = useCallback(
		(title: string) => onRenameFolder?.(folder.id, title),
		[onRenameFolder, folder.id],
	);
	const handleRenameBlur = useCallback(() => setIsRenaming(false), []);
	const shouldNavigate = canNavigateHomeFolder(folder, editMode) && !isRenaming;
	const { wrapper, card: cardCls } = draggableFolderStyles({
		draggable,
		isDragging,
		isOverTarget: overTargetId === folder.id,
	});
	const card = (
		<Folder
			className={cardCls()}
			folder={folder}
			isRenaming={isRenaming}
			linkByName={linkByName}
			menuActions={menuActions}
			onRenameBlur={handleRenameBlur}
			onTitleChange={handleTitleChange}
			style={!shouldNavigate && draggable ? NO_POINTER_EVENTS : undefined}
		/>
	);
	return (
		<div
			className={wrapper()}
			onClick={shouldNavigate || isRenaming ? undefined : () => onOpenFolder?.(folder)}
			onDragStartCapture={(e) => e.preventDefault()}
			ref={setNodeRef}
			style={{ ...place, opacity: isDragging ? 0.35 : 1 }}
			{...(draggable ? { ...attributes, ...listeners } : {})}
		>
			{shouldNavigate ? <Link href={Url.from({ pathname: folder.href })}>{card}</Link> : card}
		</div>
	);
};

export interface GroupDraggableItemsProps {
	containerKey: string;
	items: HomeItem[];
	linkByName: Record<string, CatalogLink>;
}

const layoutKeyOf = (item: HomeItem) => {
	if (item.type === "catalog") return item.name;
	if (item.type === "folder") return item.id;
	return `${item.id}:${item.w}x${item.h}`;
};

const EmptySectionBox = () => (
	<div
		className="flex flex-col items-center justify-center rounded-xl border border-dashed border-primary-border p-6"
		style={EMPTY_SECTION_PLACE}
	>
		<p className="mb-1.5 text-sm font-medium text-primary-accent">{t("empty-section-title")}</p>
		<p className="flex flex-wrap justify-center gap-1 text-center text-xs text-muted">
			{t("empty-section-description")}
		</p>
	</div>
);

const GroupDraggableItems = ({ containerKey, items, linkByName }: GroupDraggableItemsProps) => {
	const { setIsAnyCardLoading, editMode, overTargetId } = useHomeGroup();
	const places = useSectionPlaces(items, linkByName);
	const gridRef = useRef<HTMLDivElement | null>(null);
	const layoutKey = useMemo(() => items.map(layoutKeyOf).join("|"), [items]);
	const isDrawn = useCallback((item: HomeItem) => isDrawnItem(item, linkByName), [linkByName]);
	useGridReflowAnimation(gridRef, layoutKey);

	return (
		<div className="grid group-content" data-home-section={containerKey} ref={gridRef}>
			{editMode && places.length === 0 && <EmptySectionBox />}
			{places.map(({ item, place }) => {
				if (item.type === "widget")
					return (
						<DraggableWidget
							isDrawn={isDrawn}
							key={`${item.type}:${item.id}`}
							place={place}
							widget={item}
						/>
					);
				const key = item.type === "catalog" ? item.name : item.id;
				if (!editMode) return <StaticCardItem item={item} key={key} linkByName={linkByName} place={place} />;
				return item.type === "catalog" ? (
					<DraggableCard
						editMode={editMode}
						key={key}
						link={linkByName[item.name]}
						overTargetId={overTargetId}
						place={place}
						setIsAnyCardLoading={setIsAnyCardLoading}
					/>
				) : (
					<DraggableFolderCard
						editMode={editMode}
						folder={item}
						key={key}
						linkByName={linkByName}
						overTargetId={overTargetId}
						place={place}
					/>
				);
			})}
		</div>
	);
};

export default GroupDraggableItems;
