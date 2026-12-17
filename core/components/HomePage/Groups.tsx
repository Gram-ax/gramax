import { useRouter } from "@core/Api/useRouter";
import type { HomePageBreadcrumb, HomePageData, Section } from "@core/SitePresenter/SitePresenter";
import homeSections from "@core/utils/homeSections";
import FetchService from "@core-ui/ApiServices/FetchService";
import WorkspaceService from "@core-ui/ContextServices/Workspace";
import { cn } from "@core-ui/utils/cn";
import { refreshPage } from "@core-ui/utils/initGlobalFuncs";
import FavoriteService from "@ext/article/Favorite/components/FavoriteService";
import FavoriteProvider from "@ext/article/Favorite/logic/FavoriteProvider";
import type { CatalogLink } from "@ext/navigation/NavigationLinks";
import {
	type Dispatch,
	type SetStateAction,
	Suspense,
	useCallback,
	useContext,
	useEffect,
	useMemo,
	useState,
} from "react";
import { confirmSaveEmptySections, emptySectionsConfirmation } from "./confirmations";
import FolderDraftView from "./folders/FolderDraftView";
import FolderPage from "./folders/FolderPage";
import Group from "./Group";
import { HomeGroupProvider } from "./HomeGroupContext";
import HomeLayoutEditBar from "./HomeLayoutEditBar";
import { useHomeLayoutBackend } from "./hooks/useHomeLayoutBackend";
import { requestHomeReveal } from "./scroll/homeScrollMemory";
import { requestWidgetReveal, scrollHomeToWidget } from "./scroll/scrollHomeToWidget";
import { HomeScrollContext, useHomeScrollPosition } from "./scroll/useHomeScroll";
import { applyFavoriteOrder } from "./sections/favoriteOrder";
import { SectionsDnd, useHomeEditorsLoaded } from "./sections/lazyEditors";
import SectionGroups from "./sections/SectionGroups";
import { useGeneratedGroups } from "./sections/useGeneratedGroups";
import {
	selectHomeFavoriteOrder,
	selectHomeLayoutSaving,
	selectHomeSections,
	useHomepageLayoutStore,
} from "./store/homepageLayoutStore";
import { useHomepageLayoutShortcuts } from "./useHomepageLayoutShortcuts";
import homeFolderBack from "./utils/homeFolderBack";
import { buildLinkIndex, sectionToFolder } from "./utils/homeLayoutBuilders";
import { type HomeFolder, type HomeSection, UNCATEGORIZED_ID } from "./utils/homeLayoutTypes";
import type { WidgetKind } from "./utils/widgetMutations";
import { canAddHomeWidgets } from "./widgets/canAddHomeWidgets";
import { sectionWidgets, validateHomeSections } from "./widgets/validateHomeSections";

interface GroupsProps {
	className?: string;
	views: HomePageData["views"];
	rootSections?: HomePageData["rootSections"];
	hasPersonalOverride: boolean;
}

interface ViewGroupProps {
	group?: string;
	section: Section;
	setIsAnyCardLoading: Dispatch<SetStateAction<boolean>>;
	editMode?: boolean;
	breadcrumb: HomePageBreadcrumb[];
}

const SectionView = ({ section, setIsAnyCardLoading, group, editMode = false }: ViewGroupProps) => {
	const sections = useHomepageLayoutStore(selectHomeSections);
	const removeFromFolder = useHomepageLayoutStore((state) => state.removeFromFolder);
	const reorderFolderItems = useHomepageLayoutStore((state) => state.reorderFolderItems);
	const [previewFolderId, setPreviewFolderId] = useState<string | null>(null);
	const editorsLoaded = useHomeEditorsLoaded();

	// the whole dnd layer memoizes on this index, so rebuilding it every render would defeat all of it
	const linkByName = useMemo(() => buildLinkIndex(section), [section]);
	const generatedGroups = useGeneratedGroups(linkByName);

	useEffect(() => {
		if (!group) return;
		const id = requestAnimationFrame(() => {
			document
				.querySelector(`[data-group-key="${group}"]`)
				?.scrollIntoView({ behavior: "smooth", block: "start" });
		});
		return () => cancelAnimationFrame(id);
	}, [group]);

	const linksOf = useCallback(
		(homeSection: HomeSection) =>
			homeSection.items
				.flatMap((item) => (item.type === "catalog" ? [item.name] : item.type === "folder" ? item.items : []))
				.map((n) => linkByName[n])
				.filter((l): l is CatalogLink => Boolean(l)),
		[linkByName],
	);

	// also the Suspense fallback: the same layout, just not draggable yet
	const staticSections = (
		<SectionGroups
			dndSections={sections}
			generatedGroups={generatedGroups}
			linkByName={linkByName}
			linksOf={linksOf}
			setIsAnyCardLoading={setIsAnyCardLoading}
			setPreviewFolderId={setPreviewFolderId}
		/>
	);

	// the folder alone is not enough to edit it: folder ids are unique per section, not across the layout
	const preview = previewFolderId
		? (sections
				.map((homeSection) => ({
					sectionId: homeSection.id,
					folder: homeSection.items.find(
						(item): item is HomeFolder => item.type === "folder" && item.id === previewFolderId,
					),
				}))
				.find((candidate): candidate is { sectionId: string; folder: HomeFolder } =>
					Boolean(candidate.folder),
				) ?? null)
		: null;

	// a saved folder shares its position with its route; folder ids are unique per section only
	const scrollHref = preview
		? (preview.folder.href ?? `draft:${preview.sectionId}/${preview.folder.id}`)
		: section.href;
	useHomeScrollPosition(scrollHref, preview ? "folder" : "home", section);

	if (preview) {
		return (
			<FolderDraftView
				editMode={editMode}
				folder={preview.folder}
				linkByName={linkByName}
				onBack={() => setPreviewFolderId(null)}
				onRemoveFromFolder={(name) => removeFromFolder(preview.sectionId, preview.folder.id, name)}
				onReorder={(newOrder) => reorderFolderItems(preview.sectionId, preview.folder.id, newOrder)}
				setIsAnyCardLoading={setIsAnyCardLoading}
			/>
		);
	}

	// out of edit mode too once loaded: swapping trees on every toggle would reload each widget iframe
	return editMode || editorsLoaded ? (
		<Suspense fallback={staticSections}>
			<SectionsDnd
				editMode={editMode}
				generatedGroups={generatedGroups}
				linkByName={linkByName}
				linksOf={linksOf}
				sections={sections}
				setIsAnyCardLoading={setIsAnyCardLoading}
				setPreviewFolderId={setPreviewFolderId}
			/>
		</Suspense>
	) : (
		staticSections
	);
};

const FolderView = ({ section, setIsAnyCardLoading, editMode, breadcrumb }: ViewGroupProps) => {
	const router = useRouter();
	const sections = useHomepageLayoutStore(selectHomeSections);
	const removeFromFolder = useHomepageLayoutStore((state) => state.removeFromFolder);
	const reorderFolderItems = useHomepageLayoutStore((state) => state.reorderFolderItems);
	useHomeScrollPosition(section.href, "folder", section);

	const linkByName = useMemo(() => buildLinkIndex(section), [section]);
	const foldersFromSections = useMemo(
		() => Object.entries(section.sections || {}).map(([id, child]) => sectionToFolder(id, child)),
		[section],
	);
	const groupContext = useMemo(() => ({ setIsAnyCardLoading, linkByName }), [setIsAnyCardLoading, linkByName]);

	const parentHref = breadcrumb[breadcrumb.length - 2]?.href ?? "/";
	// the folder page is addressed by its own href, so the store lookup needs no extra field on the wire
	const path = useMemo(() => homeSections.getHomePathSections(section.href), [section.href]);
	const folderId = path[path.length - 1];
	const folderTarget = useMemo(() => {
		const containerId = path.length === 1 ? UNCATEGORIZED_ID : path.length === 2 ? path[0] : null;
		const folder = containerId
			? sections
					.find((section) => section.id === containerId)
					?.items.find((item): item is HomeFolder => item.type === "folder" && item.id === folderId)
			: null;
		return folder && containerId ? { containerId, folderId, folder } : null;
	}, [path, folderId, sections]);
	const items = folderTarget?.folder.items ?? (section.catalogLinks || []).map((l) => l.name);
	const folderEditMode = editMode && Boolean(folderTarget);

	const onBack = () => {
		const back = homeFolderBack(folderTarget, parentHref, folderId);
		requestHomeReveal(back.href, back.selector);
		void router.pushPath(back.href);
	};

	return (
		<FolderPage
			editMode={folderEditMode}
			extra={
				<HomeGroupProvider value={groupContext}>
					<Group catalogLinks={[]} items={foldersFromSections} />
				</HomeGroupProvider>
			}
			items={items}
			linkByName={linkByName}
			onBack={onBack}
			onRemoveFromFolder={
				folderTarget
					? (name) => removeFromFolder(folderTarget.containerId, folderTarget.folderId, name)
					: undefined
			}
			onReorder={
				folderTarget
					? (newOrder) => reorderFolderItems(folderTarget.containerId, folderTarget.folderId, newOrder)
					: undefined
			}
			setIsAnyCardLoading={setIsAnyCardLoading}
			title={section.title}
		/>
	);
};

const Groups = (props: GroupsProps) => {
	const { className, hasPersonalOverride, rootSections, views } = props;
	const [isAnyCardLoading, setIsAnyCardLoading] = useState(false);
	const isSaving = useHomepageLayoutStore(selectHomeLayoutSaving);
	const activeView = useHomepageLayoutStore((state) => state.activeView);
	const init = useHomepageLayoutStore((state) => state.init);
	const editScope = useHomepageLayoutStore((state) => state.editScope);
	const beginSave = useHomepageLayoutStore((state) => state.beginSave);
	const finishSave = useHomepageLayoutStore((state) => state.finishSave);
	const commitEdit = useHomepageLayoutStore((state) => state.commitEdit);
	const cancelEdit = useHomepageLayoutStore((state) => state.cancelEdit);
	const deleteGroup = useHomepageLayoutStore((state) => state.deleteGroup);
	const selectWidget = useHomepageLayoutStore((state) => state.selectWidget);
	const homeScroll = useContext(HomeScrollContext);
	const addGroup = useHomepageLayoutStore((state) => state.addGroup);
	const hasUnsavedChanges = useHomepageLayoutStore((state) => state.hasUnsavedChanges());
	const hasUnsavedLayoutChanges = useHomepageLayoutStore((state) => state.hasUnsavedLayoutChanges());
	const setHomeHref = useHomepageLayoutStore((state) => state.setHomeHref);
	const sections = useHomepageLayoutStore(selectHomeSections);
	const editMode = editScope !== null;
	const { section, breadcrumb, group } = views[activeView];

	const isMainPage = breadcrumb.length === 0;
	const ViewGroup = !isMainPage ? FolderView : SectionView;
	const saveUrl = useHomeLayoutBackend(editScope);
	const workspace = WorkspaceService.current();
	const workspacePath = workspace?.path;
	const isCloudWorkspace = Boolean(workspace?.enterpriseCloud?.url);

	useEffect(() => {
		setHomeHref(section.href);
	}, [section.href, setHomeHref]);

	useEffect(() => {
		init(
			rootSections?.global ?? views.global.section,
			rootSections?.personal ?? views.personal.section,
			hasPersonalOverride,
			workspacePath,
		);
	}, [hasPersonalOverride, init, rootSections, views, workspacePath]);

	useHomepageLayoutShortcuts(editMode && !isSaving);

	const emptySectionKeys = isMainPage
		? sections
				.filter((section) => section.id !== UNCATEGORIZED_ID && section.items.length === 0)
				.map((section) => section.id)
		: [];

	const addWidget = useHomepageLayoutStore((state) => state.addWidget);
	const canAddWidgets =
		editScope !== null &&
		canAddHomeWidgets({
			isCloudWorkspace,
			cloudWidgetStorageConfigured: workspace?.enterpriseCloud?.widgetStorageConfigured,
		});

	const handleAddWidget = (kind: WidgetKind) => {
		requestWidgetReveal(addWidget(kind));
	};

	const handleSave = useCallback(async () => {
		const session = beginSave();
		if (!session) return;
		try {
			const state = useHomepageLayoutStore.getState();
			if (state.editSession !== session || !state.editScope) return;
			const saveFavorites = () => {
				const favoriteOrder = selectHomeFavoriteOrder(state);
				if (!workspacePath || !favoriteOrder) return;
				const savedOrder = new FavoriteProvider(workspacePath).getFavoriteCatalogNames();
				FavoriteService.setCatalogs(applyFavoriteOrder(savedOrder, favoriteOrder));
			};
			if (!state.hasUnsavedLayoutChanges()) {
				saveFavorites();
				commitEdit();
				return;
			}
			const sections = selectHomeSections(state);
			const broken = validateHomeSections(sections, sectionWidgets(state.editSnapshot?.sections ?? []));
			if (broken) {
				if (homeScroll) scrollHomeToWidget(homeScroll.container, broken.widgetId);
				selectWidget(broken.widgetId);
				return;
			}
			const emptySectionKeys = isMainPage
				? sections
						.filter((section) => section.id !== UNCATEGORIZED_ID && section.items.length === 0)
						.map((section) => section.id)
				: [];
			const response = await FetchService.fetch(
				saveUrl,
				JSON.stringify({
					scope: state.editScope,
					sections: sections.filter((section) => !emptySectionKeys.includes(section.id)),
				}),
			);
			if (!response.ok) return;
			if (useHomepageLayoutStore.getState().editSession !== session) return;
			saveFavorites();
			for (const key of emptySectionKeys) deleteGroup(key);
			commitEdit();
			// GES Cloud gives saved widgets new content versions; the editor must not keep the old ones.
			if (state.editScope === "global" || isCloudWorkspace) await refreshPage();
		} finally {
			finishSave(session);
		}
	}, [
		beginSave,
		finishSave,
		commitEdit,
		homeScroll,
		selectWidget,
		isMainPage,
		saveUrl,
		deleteGroup,
		isCloudWorkspace,
		workspacePath,
	]);

	const handleSaveOnExit = useCallback(async () => {
		if (hasUnsavedLayoutChanges && emptySectionKeys.length && !(await confirmSaveEmptySections())) return;
		await handleSave();
	}, [emptySectionKeys.length, handleSave, hasUnsavedLayoutChanges]);

	return (
		<div className={cn("flex-1", className)} style={isAnyCardLoading || isSaving ? { pointerEvents: "none" } : {}}>
			<div className="mx-auto flex flex-col gap-12 max-[40rem]:gap-8">
				<ViewGroup
					breadcrumb={breadcrumb}
					editMode={editMode}
					group={group}
					section={section}
					setIsAnyCardLoading={setIsAnyCardLoading}
				/>
			</div>
			<HomeLayoutEditBar
				editScope={editScope}
				hasUnsavedChanges={hasUnsavedChanges}
				isSaving={isSaving}
				onAddSection={isMainPage ? addGroup : undefined}
				onAddWidget={isMainPage && canAddWidgets ? handleAddWidget : undefined}
				onCancel={cancelEdit}
				onSave={handleSave}
				onSaveOnExit={handleSaveOnExit}
				saveConfirmation={
					hasUnsavedLayoutChanges && emptySectionKeys.length ? emptySectionsConfirmation() : undefined
				}
			/>
		</div>
	);
};

export default Groups;
