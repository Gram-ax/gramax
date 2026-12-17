import {
	type CollisionDetection,
	closestCenter,
	DndContext,
	type DragEndEvent,
	DragOverlay,
	pointerWithin,
	useDndContext,
} from "@dnd-kit/core";
import { arrayMove, rectSortingStrategy, SortableContext, sortableKeyboardCoordinates } from "@dnd-kit/sortable";
import FavoriteService from "@ext/article/Favorite/components/FavoriteService";
import type { CatalogLink } from "@ext/navigation/NavigationLinks";
import { type RefObject, useCallback, useMemo, useRef, useState } from "react";
import { cardId } from "../dnd/ids";
import { isOverElement } from "../dnd/isOverElement";
import { cardDropAnimation, useHomeDndOptions } from "../dnd/sensors";
import { DraggableFolderCatalog } from "../folders/folderDnd";
import { useHomeGroup } from "../HomeGroupContext";
import { CardOverlay } from "../overlays";
import { useHomepageLayoutStore } from "../store/homepageLayoutStore";
import { applyFavoriteOrder } from "./favoriteOrder";

const FavoriteDragOverlay = ({ link, overGap }: { link: CatalogLink | undefined; overGap: RefObject<boolean> }) => {
	const { collisions } = useDndContext();
	const cursorClass =
		collisions?.length === 0 && !overGap.current
			? "contents cursor-not-allowed [&_*]:!cursor-not-allowed"
			: "contents";

	return (
		<div className={cursorClass}>
			<DragOverlay dropAnimation={cardDropAnimation}>{link ? <CardOverlay link={link} /> : null}</DragOverlay>
		</div>
	);
};

export interface FavoriteCardsDndProps {
	catalogLinks: CatalogLink[];
	favoritesRef: RefObject<HTMLDivElement>;
}

const FavoriteCardsDnd = ({ catalogLinks, favoritesRef }: FavoriteCardsDndProps) => {
	const { setIsAnyCardLoading } = useHomeGroup();
	const { catalogs } = FavoriteService.value;
	const setFavoriteOrder = useHomepageLayoutStore((state) => state.setFavoriteOrder);
	const gridRef = useRef<HTMLDivElement>(null);
	const overGap = useRef(false);
	const [activeLink, setActiveLink] = useState<CatalogLink | undefined>();
	const dndOptions = useHomeDndOptions(sortableKeyboardCoordinates);
	const sortableIds = useMemo(() => catalogLinks.map((link) => cardId(link.name)), [catalogLinks]);
	const collisionDetection = useCallback<CollisionDetection>(
		(args) => {
			overGap.current = false;
			if (!isOverElement(args, gridRef.current)) {
				const nextSectionTop = favoritesRef.current?.nextElementSibling?.getBoundingClientRect().top;
				// Keep the drag cursor through the gap below Favorites.
				overGap.current = nextSectionTop !== undefined && isOverElement(args, gridRef.current, nextSectionTop);
				return [];
			}
			const hits = pointerWithin(args);
			return hits.length > 0 ? hits : closestCenter(args);
		},
		[favoritesRef],
	);

	const handleDragEnd = ({ active, over }: DragEndEvent) => {
		setActiveLink(undefined);
		if (!over || active.id === over.id) return;
		const from = sortableIds.indexOf(String(active.id));
		const to = sortableIds.indexOf(String(over.id));
		if (from < 0 || to < 0) return;
		const order = arrayMove(catalogLinks, from, to).map((link) => link.name);
		setFavoriteOrder(applyFavoriteOrder(catalogs, order), catalogs);
	};

	return (
		<DndContext
			{...dndOptions}
			collisionDetection={collisionDetection}
			onDragCancel={() => setActiveLink(undefined)}
			onDragEnd={handleDragEnd}
			onDragStart={({ active }) => setActiveLink(catalogLinks[sortableIds.indexOf(String(active.id))])}
		>
			<SortableContext items={sortableIds} strategy={rectSortingStrategy}>
				<div className="grid group-content" ref={gridRef}>
					{catalogLinks.map((link) => (
						<DraggableFolderCatalog key={link.name} link={link} setIsAnyCardLoading={setIsAnyCardLoading} />
					))}
				</div>
			</SortableContext>
			<FavoriteDragOverlay link={activeLink} overGap={overGap} />
		</DndContext>
	);
};

export default FavoriteCardsDnd;
