import { useRouter } from "@core/Api/useRouter";
import { useNavTreePersistence } from "@core/SitePresenter/NavTreeStateManager";
import MimeTypes from "@core-ui/ApiServices/Types/MimeTypes";
import ArticlePropsService from "@core-ui/ContextServices/ArticleProps";
import ModalToOpenService from "@core-ui/ContextServices/ModalToOpenService/ModalToOpenService";
import ModalToOpen from "@core-ui/ContextServices/ModalToOpenService/model/ModalsToOpen";
import PageDataContextService from "@core-ui/ContextServices/PageDataContext";
import { useDeferApi } from "@core-ui/hooks/useApi";
import { useCatalogPropsStore } from "@core-ui/stores/CatalogPropsStore/CatalogPropsStore.provider";
import { cn } from "@core-ui/utils/cn";
import {
	type Collision,
	type CollisionDetection,
	DndContext,
	DragOverlay,
	MeasuringFrequency,
	MeasuringStrategy,
} from "@dnd-kit/core";
import { usePutArticleIntoGroup } from "@ext/catalog/views/logic/hooks/usePutArticleIntoGroup";
import { useRemoveItems } from "@ext/item/actions/DeleteArticleTrigger";
import type OtherLanguagesPresentWarning from "@ext/localization/actions/OtherLanguagesPresentWarning";
import { shouldShowActionWarning } from "@ext/localization/actions/OtherLanguagesPresentWarning";
import DragTreeTransformer from "@ext/navigation/catalog/drag/logic/DragTreeTransformer";
import { useProvideCreateArticle } from "@ext/navigation/catalog/SidebarNavigation/hooks/useCreateArticle";
import { useGroupedNavigationDnd } from "@ext/navigation/catalog/SidebarNavigation/hooks/useGroupedNavigationDnd";
import { useMultiSelectionReset } from "@ext/navigation/catalog/SidebarNavigation/hooks/useMultiSelectionReset";
import { useNavigationBackspaceDelete } from "@ext/navigation/catalog/SidebarNavigation/hooks/useNavigationBackspaceDelete";
import { useNavigationDnd } from "@ext/navigation/catalog/SidebarNavigation/hooks/useNavigationDnd";
import {
	navigationTreeStore,
	useNavigationTreeStore,
} from "@ext/navigation/catalog/SidebarNavigation/store/navigationTreeStore";
import { parseBeforeItemSlotId } from "@ext/navigation/catalog/SidebarNavigation/utils/beforeItemSlot";
import { DropMode, type PersistedDropMode } from "@ext/navigation/catalog/SidebarNavigation/utils/dropMode";
import { parseGroupSlotId } from "@ext/navigation/catalog/SidebarNavigation/utils/groupSlotId";
import { isGroupNode } from "@ext/navigation/catalog/SidebarNavigation/utils/isGroupNode";
import { navigationCollisionDetection } from "@ext/navigation/catalog/SidebarNavigation/utils/navigationCollisionDetection";
import { nodeModelsToItemLinks } from "@ext/navigation/catalog/SidebarNavigation/utils/nodeModelsToItemLinks";
import type { ItemLink } from "@ext/navigation/NavigationLinks";
import type { NodeModel } from "@minoru/react-dnd-treeview";
import { useSidebar } from "@ui-kit/Sidebar";
import { type ComponentProps, type ReactNode, useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { VirtualNavigationTree } from "../Helpers/VirtualNavigationTree";
import { NavigationDragPreview } from "../SidebarDragnDrop/NavigationDragPreview";
import { NavigationDropMeasurer } from "../SidebarDragnDrop/NavigationDropMeasurer";
import { NavigationAncestorLines } from "../SidebarInsertionLine/NavigationAncestorLines";
import { AddRootArticleRow } from "./AddRootArticleRow";
import { NavigationGroupFirstSlot } from "./NavigationGroupFirstSlot";
import { NavigationGroupLastSlot } from "./NavigationGroupLastSlot";
import { NavigationTreeItem } from "./NavigationTreeItem";

// Hoisted: a fresh object here would be a new dnd-kit measuring config on every render, which rebuilds
// the dnd context and re-renders every item that calls useDraggable — i.e. the whole tree.
const MEASURING = {
	droppable: { strategy: MeasuringStrategy.WhileDragging, frequency: MeasuringFrequency.Optimized },
};

const ROOT_GROUP_GAP_PX = 12;
const COLLISION_PROBE_INSET_PX = 20;

const pickCollision = (collisions: Collision[]) => {
	const beforeItemCollision = collisions.find((collision) => parseBeforeItemSlotId(String(collision.id)));
	return beforeItemCollision ? [beforeItemCollision] : collisions;
};

export const NavigationTree = ({ items, beforeGroups }: { items: ItemLink[]; beforeGroups?: ReactNode }) => {
	const isReadOnly = PageDataContextService.value.conf.isReadOnly;
	const articleProps = ArticlePropsService.value;
	const supportedLanguages = useCatalogPropsStore((state) => state.data?.supportedLanguages, "shallow");
	const catalogName = useCatalogPropsStore((state) => state.data?.name);
	const catalogBehavior = useCatalogPropsStore((state) => state.data?.behavior, "shallow");
	const router = useRouter();
	const { isMobile } = useSidebar();
	const treeScope = `${catalogName ?? ""}:${PageDataContextService.value.language.content ?? ""}`;

	const articlePropsRef = useRef(articleProps);

	const { effectiveItems, toggle, reconcileDrop } = useNavTreePersistence(catalogName, items, supportedLanguages);
	const currentItemsRef = useRef(effectiveItems);
	const pendingDropScopeRef = useRef<string>(null);

	const { call: updateCatalogNav } = useDeferApi<NodeModel<ItemLink>[]>({ opts: { mime: MimeTypes.json } });

	const {
		setNavItems,
		setOnDrop,
		setOnToggle,
		setDragLocked,
		setGrouped,
		setCatalogBehavior,
		setMultiSelectEnabled,
		flatIndex,
		draggedIds,
	} = useNavigationTreeStore((s) => ({
		setNavItems: s.setNavItems,
		setOnDrop: s.setOnDrop,
		setOnToggle: s.setOnToggle,
		setDragLocked: s.setDragLocked,
		setGrouped: s.setGrouped,
		setCatalogBehavior: s.setCatalogBehavior,
		setMultiSelectEnabled: s.setMultiSelectEnabled,
		flatIndex: s.flatIndex,
		draggedIds: s.draggedIds,
	}));

	const containerRef = useRef<HTMLDivElement>(null);
	const removeItems = useRemoveItems();
	useNavigationBackspaceDelete(containerRef, removeItems);
	articlePropsRef.current = articleProps;

	// dnd-kit positions the overlay with `position: fixed`. The navigation scroll container sets `contain: layout`
	// and the navigation layout has a `transform`, and each of those makes an ancestor the containing block for
	// fixed descendants — an in-place overlay would then be offset by that ancestor's own position. Rendering it
	// into `<body>` keeps the preview under the cursor. Resolved in an effect so SSR renders no portal.
	const [overlayHost, setOverlayHost] = useState<HTMLElement | null>(null);
	useEffect(() => setOverlayHost(document.body), []);

	const putIntoGroup = usePutArticleIntoGroup();
	const isGroupedView = useNavigationTreeStore((state) =>
		state.rootIds.some((id) => isGroupNode(state.flatIndex[id])),
	);

	useEffect(() => setGrouped(isGroupedView), [isGroupedView, setGrouped]);
	useEffect(
		() => setMultiSelectEnabled(!isReadOnly && !isGroupedView && !isMobile),
		[isReadOnly, isGroupedView, isMobile, setMultiSelectEnabled],
	);
	useMultiSelectionReset(containerRef);
	useProvideCreateArticle(putIntoGroup);

	useLayoutEffect(() => {
		if (pendingDropScopeRef.current === treeScope) return;
		currentItemsRef.current = effectiveItems;
		setNavItems(effectiveItems, treeScope);
	}, [effectiveItems, treeScope, setNavItems]);

	// biome-ignore lint/correctness/useExhaustiveDependencies: expected
	const handleOnDrop = useCallback(
		async (draggedIds: string[], anchorId: string, mode: PersistedDropMode) => {
			const previousItems = currentItemsRef.current;
			const flatItems = DragTreeTransformer.getRenderDragNav(previousItems);
			const draggedNodes = flatItems.filter((n) => draggedIds.includes(n.data?.ref?.path));
			if (draggedNodes.length !== draggedIds.length) return;

			const withoutDragged = flatItems.filter((n) => !draggedNodes.includes(n));
			const anchorNode = withoutDragged.find((n) => n.data?.ref?.path === anchorId);
			if (!anchorNode) return;

			const anchorIndex = withoutDragged.indexOf(anchorNode);
			const parent = mode === DropMode.Into ? anchorNode.id : anchorNode.parent;
			const insertIndex = mode === DropMode.Before ? anchorIndex : anchorIndex + 1;
			const newTree: NodeModel<ItemLink>[] = [
				...withoutDragged.slice(0, insertIndex),
				...draggedNodes.map((n) => ({ ...n, parent })),
				...withoutDragged.slice(insertIndex),
			];

			if (!draggedIds.some((id) => DragTreeTransformer.isModified(id, flatItems, newTree))) return;

			const updateDisplayedItems = (links: ItemLink[]) => {
				if (navigationTreeStore.getState().scope !== treeScope) return;
				currentItemsRef.current = links;
				setNavItems(links, treeScope);
			};

			pendingDropScopeRef.current = treeScope;
			setDragLocked(true);
			updateDisplayedItems(nodeModelsToItemLinks(newTree, DragTreeTransformer.getRootId()));
			if (mode === DropMode.Into) navigationTreeStore.getState().toggleExpanded(anchorId, true);
			try {
				const newItems = await updateCatalogNav({
					url: (api) => api.updateCatalogNav(articlePropsRef.current.ref.path),
					opts: {
						body: { draggedItemPaths: draggedIds, old: flatItems, new: newTree },
						parse: "json",
						mime: MimeTypes.json,
					},
				});

				if (!newItems) {
					updateDisplayedItems(previousItems);
					return;
				}
				if (navigationTreeStore.getState().scope !== treeScope) return;

				const currentItem = newItems.find((i) => i.data.isCurrentLink);
				if (currentItem) void router.pushPath(currentItem.data.pathname, undefined, { keepSticky: true });

				const preservedItems = reconcileDrop(flatItems, newItems, draggedIds);
				updateDisplayedItems(nodeModelsToItemLinks(preservedItems, DragTreeTransformer.getRootId()));
				navigationTreeStore.getState().clearMultiSelected();
			} catch (error) {
				updateDisplayedItems(previousItems);
				throw error;
			} finally {
				if (pendingDropScopeRef.current === treeScope) pendingDropScopeRef.current = null;
				setDragLocked(false);
			}
		},
		[updateCatalogNav, reconcileDrop, setNavItems, setDragLocked, treeScope],
	);

	const onDrop = useCallback(
		async (...args: Parameters<typeof handleOnDrop>) => {
			if (shouldShowActionWarning(supportedLanguages?.length)) {
				ModalToOpenService.setValue<ComponentProps<typeof OtherLanguagesPresentWarning>>(
					ModalToOpen.MultilangActionConfirm,
					{
						action: () => handleOnDrop(...args),
						isOpen: true,
						onClose: () => ModalToOpenService.resetValue(),
					},
				);
			} else {
				await handleOnDrop(...args);
			}
		},
		[supportedLanguages?.length, handleOnDrop],
	);

	useEffect(() => {
		setOnDrop(isReadOnly ? null : onDrop);
	}, [isReadOnly, onDrop, setOnDrop]);

	useLayoutEffect(() => {
		if (catalogBehavior) setCatalogBehavior(catalogBehavior);
	}, [catalogBehavior, setCatalogBehavior]);

	useEffect(() => {
		setOnToggle((id, open) => {
			const path = navigationTreeStore.getState().flatIndex[id]?.ref?.path;
			if (!path) return;
			toggle(path, open);
		});
		return () => setOnToggle(null);
	}, [toggle, setOnToggle]);

	const hierarchicalDnd = useNavigationDnd(containerRef);
	const groupedDnd = useGroupedNavigationDnd(containerRef, putIntoGroup);
	const { sensors, onDragStart, onDragMove, onDragEnd, onDragCancel } = isGroupedView ? groupedDnd : hierarchicalDnd;

	const collisionDetection = useCallback<CollisionDetection>((args) => {
		const direct = pickCollision(navigationCollisionDetection(args));
		if (direct.length > 0 || !args.pointerCoordinates) return direct;

		const containerRect = containerRef.current?.getBoundingClientRect();
		const { x, y } = args.pointerCoordinates;
		if (
			!containerRect ||
			x < containerRect.left ||
			x > containerRect.right ||
			y < containerRect.top ||
			y > containerRect.bottom
		) {
			return direct;
		}

		const probeX = Math.max(containerRect.left, containerRect.right - COLLISION_PROBE_INSET_PX);
		const horizontal = pickCollision(
			navigationCollisionDetection({ ...args, pointerCoordinates: { x: probeX, y } }),
		);
		if (horizontal.length > 0) return horizontal;

		return navigationCollisionDetection({
			...args,
			pointerCoordinates: { x: probeX, y: y - ROOT_GROUP_GAP_PX },
		}).filter((collision) => {
			const id = String(collision.id);
			return !parseBeforeItemSlotId(id) && !parseGroupSlotId(id);
		});
	}, []);

	return (
		<DndContext
			autoScroll={false}
			collisionDetection={collisionDetection}
			measuring={MEASURING}
			onDragCancel={onDragCancel}
			onDragEnd={onDragEnd}
			onDragMove={onDragMove}
			onDragOver={onDragMove}
			onDragStart={onDragStart}
			sensors={sensors}
		>
			<NavigationDropMeasurer />
			<div
				className={cn(
					"relative mt-4 flex flex-col gap-3 [transform:translateZ(0)] [&_li]:mb-0 [&_li]:list-none",
					draggedIds.length > 0 && "pointer-events-none",
				)}
				ref={containerRef}
			>
				{beforeGroups}
				<VirtualNavigationTree
					afterLastGroup={(groupId) => <NavigationGroupLastSlot groupId={groupId} />}
					ancestorLines={({ id, level }) => <NavigationAncestorLines id={id} level={level} />}
					beforeGroup={(groupId) => <NavigationGroupFirstSlot groupId={groupId} />}
					containerRef={containerRef}
				>
					{({ id, level }) => <NavigationTreeItem id={id} level={level} virtualized />}
				</VirtualNavigationTree>
			</div>
			<AddRootArticleRow />
			{overlayHost &&
				createPortal(
					// The preview follows the cursor from <body>: as a hover target it reads as leaving the collapsed sidebar.
					<DragOverlay className="pointer-events-none">
						{draggedIds.length > 0 && flatIndex[draggedIds[0]] && (
							<NavigationDragPreview
								extraCount={draggedIds.length - 1}
								name={flatIndex[draggedIds[0]].title}
							/>
						)}
					</DragOverlay>,
					overlayHost,
				)}
		</DndContext>
	);
};
