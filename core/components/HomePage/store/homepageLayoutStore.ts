import type { Section } from "@core/SitePresenter/SitePresenter";
import t from "@ext/localization/locale/translate";
import type { WidgetLayoutItem } from "@ext/workspace/WorkspaceConfig";
import isEqual from "lodash/isEqual";
import { create } from "zustand";
import { persist } from "zustand/middleware";
import * as folderOps from "../utils/folderMutations";
import { buildState } from "../utils/homeLayoutBuilders";
import type { HomeItem, HomeLayoutEditScope, HomeSections, LayoutSnapshot } from "../utils/homeLayoutTypes";
import * as sectionOps from "../utils/sectionMutations";
import { markSharedWidgets } from "../utils/sharedWidgets";
import * as widgetOps from "../utils/widgetMutations";
import type { HomeItemSize } from "../utils/widgetSizes";

type HomepageSnapshot = LayoutSnapshot & { favoriteOrder?: string[] };

const emptySnapshot: HomepageSnapshot = { sections: [] };

const UNDO_HISTORY_LIMIT = 50;

const comparisons = new WeakMap<HomeSections, WeakMap<HomeSections, boolean>>();
const isSameSections = (a: HomeSections, b: HomeSections) => {
	if (a === b) return true;
	let entries = comparisons.get(a);
	if (!entries) {
		entries = new WeakMap();
		comparisons.set(a, entries);
	}
	if (!entries.has(b)) entries.set(b, isEqual(a, b));
	return entries.get(b);
};

const isSameLayoutSnapshot = (a: LayoutSnapshot, b: LayoutSnapshot) => isSameSections(a.sections, b.sections);

// A page refresh rebuilds every item from new data; a widget handed a new object reloads its frame and editor.
const keepUnchangedWidgets = (prev: HomeSections, next: HomeSections): HomeSections => {
	if (isSameSections(prev, next)) return prev;
	const prevWidgets = new Map(
		prev
			.flatMap((section) => section.items)
			.flatMap((item) => (item.type === "widget" ? [[item.id, item] as const] : [])),
	);
	return next.map((section) => ({
		...section,
		items: section.items.map((item) => {
			const prevItem = item.type === "widget" ? prevWidgets.get(item.id) : undefined;
			return prevItem && isEqual(prevItem, item) ? prevItem : item;
		}),
	}));
};

const isSharedWidget = (state: Pick<HomepageLayoutStore, "views" | "activeView">, id: string) =>
	widgetOps.findWidget(state.views[state.activeView].sections, id)?.shared === true;

const hasAnyCatalog = (sections: HomeSections) =>
	sections.some((section) =>
		section.items.some((item) => item.type === "catalog" || (item.type === "folder" && item.items.length > 0)),
	);

interface HomepageLayoutStore {
	views: Record<HomeLayoutEditScope, HomepageSnapshot>;
	activeView: HomeLayoutEditScope;
	editScope: HomeLayoutEditScope | null;
	editSession: object | null;
	saveSession: object | null;
	editSnapshot: LayoutSnapshot | null;
	/** A file rewritten in place: the document is unchanged, and undo does not restore the old bytes. */
	hasOverwrittenResources: boolean;
	/** The first GES Cloud sync may still replace the layout and widget files; editing waits for it. */
	isCloudSyncing: boolean;
	history: HomepageSnapshot[];
	future: HomepageSnapshot[];
	homeHref: string;
	workspacePath?: string;
	hasPersonalOverride: boolean;
	hasCatalogsByScope: Record<HomeLayoutEditScope, boolean>;

	init(
		globalSection: Section,
		personalSection?: Section,
		hasPersonalOverride?: boolean,
		workspacePath?: string,
	): void;
	setActiveView(view: HomeLayoutEditScope): void;
	setCloudSyncing(isCloudSyncing: boolean): void;
	attachCloudWidget(path: string, widget: WidgetLayoutItem): void;
	beginEdit(scope: HomeLayoutEditScope): void;
	beginSave(): object | null;
	finishSave(session: object): void;
	commitEdit(): void;
	cancelEdit(): void;
	hasUnsavedLayoutChanges(): boolean;
	hasUnsavedChanges(): boolean;
	markWidgetResourceOverwritten(id: string, workspacePath: string | undefined, session: object | null): void;
	canUndo(): boolean;
	undo(): void;
	canRedo(): boolean;
	redo(): void;
	setHomeHref(homeHref: string): void;
	setSections(sections: HomeSections): void;
	setFavoriteOrder(order: string[], savedOrder: string[]): void;
	addGroup(): void;
	setGroupTitle(key: string, title: string): void;
	deleteGroup(key: string): void;
	convertSectionToFolder(key: string): void;
	convertFolderToSection(folderId: string): void;
	deleteFolder(folderId: string): void;
	renameFolder(folderId: string, title: string): void;
	removeFromFolder(sectionId: string, folderId: string, catalogName: string): void;
	reorderFolderItems(sectionId: string, folderId: string, newOrder: string[]): void;
	selectedWidget: { id: string } | null;
	widgetEdit: { id: string; historyPushed: boolean } | null;
	beginWidgetEdit(id: string): void;
	endWidgetEdit(id: string): void;
	selectWidget(id: string): void;
	deselectWidget(): void;
	addWidget(kind: widgetOps.WidgetKind): string;
	updateWidget(id: string, update: widgetOps.WidgetPropsUpdate): void;
	removeWidget(id: string): void;
	/** Set while a widget is dragged by its corner; the whole drag is one history step. */
	widgetResize: { origin: HomepageSnapshot; historyPushed: boolean } | null;
	beginWidgetResize(): void;
	resizeWidgetLive(id: string, size: HomeItemSize, cols: number, isDrawn: (item: HomeItem) => boolean): void;
	endWidgetResize(): void;
}

export const selectHomeSections = (state: HomepageLayoutStore) => state.views[state.activeView].sections;
export const selectHomeFavoriteOrder = (state: HomepageLayoutStore) => state.views[state.activeView].favoriteOrder;
export const selectHomeLayoutSaving = (state: HomepageLayoutStore) => state.saveSession !== null;

export const useHomepageLayoutStore = create<HomepageLayoutStore>()(
	persist(
		(set, get) => {
			const setLayout = (updater: (sections: HomeSections) => HomeSections) => {
				set((state) => {
					if (state.editScope === null) return {};
					const prevSnapshot = state.views[state.activeView];
					const nextSections = updater(prevSnapshot.sections);
					if (isSameSections(nextSections, prevSnapshot.sections)) return {};
					return {
						history: [...state.history, prevSnapshot].slice(-UNDO_HISTORY_LIMIT),
						widgetEdit: state.widgetEdit && { ...state.widgetEdit, historyPushed: false },
						future: [],
						views: { ...state.views, [state.activeView]: { ...prevSnapshot, sections: nextSections } },
					};
				});
			};

			return {
				views: { personal: emptySnapshot, global: emptySnapshot },
				activeView: "global",
				editScope: null,
				editSession: null,
				saveSession: null,
				editSnapshot: null,
				hasOverwrittenResources: false,
				isCloudSyncing: false,
				history: [],
				future: [],
				homeHref: "/",
				workspacePath: undefined,
				hasPersonalOverride: false,
				hasCatalogsByScope: { global: false, personal: false },
				selectedWidget: null,
				widgetEdit: null,
				widgetResize: null,

				init(globalSection, personalSection = globalSection, hasPersonalOverride = false, workspacePath) {
					const { editScope, saveSession, views, workspacePath: previousWorkspacePath } = get();
					const sameWorkspace = previousWorkspacePath === workspacePath;
					if (editScope !== null && sameWorkspace) return;
					const globalView = {
						sections: keepUnchangedWidgets(views.global.sections, buildState(globalSection).sections),
					};
					const personalView = {
						sections: keepUnchangedWidgets(views.personal.sections, buildState(personalSection).sections),
					};
					set({
						views: { global: globalView, personal: personalView },
						editScope: null,
						editSession: null,
						saveSession: sameWorkspace ? saveSession : null,
						editSnapshot: null,
						hasOverwrittenResources: false,
						history: [],
						future: [],
						workspacePath,
						selectedWidget: null,
						widgetEdit: null,
						widgetResize: null,
						hasPersonalOverride,
						hasCatalogsByScope: {
							global: hasAnyCatalog(globalView.sections),
							personal: hasAnyCatalog(personalView.sections),
						},
					});
				},

				setActiveView(view) {
					set((state) => (state.editScope !== null ? {} : { activeView: view }));
				},

				attachCloudWidget(path, loaded) {
					set((state) => {
						if (state.workspacePath !== path) return {};
						const attach = <T extends LayoutSnapshot>(snapshot: T): T => ({
							...snapshot,
							sections: snapshot.sections.map((section) => ({
								...section,
								items: section.items.map((item) => {
									if (
										item.type !== "widget" ||
										item.id !== loaded.id ||
										item.hash !== loaded.hash ||
										item.widget !== loaded.widget
									)
										return item;
									if (
										item.widget === "content" &&
										loaded.widget === "content" &&
										!item.props.document
									)
										return { ...item, props: { ...item.props, document: loaded.props.document } };
									if (
										item.widget === "html" &&
										loaded.widget === "html" &&
										item.props.html === undefined
									)
										return { ...item, props: { ...item.props, html: loaded.props.html } };
									return item;
								}),
							})),
						});
						return {
							views: { global: attach(state.views.global), personal: attach(state.views.personal) },
							editSnapshot: state.editSnapshot && attach(state.editSnapshot),
							history: state.history.map(attach),
							future: state.future.map(attach),
						};
					});
				},

				setCloudSyncing(isCloudSyncing) {
					set({ isCloudSyncing });
				},

				beginEdit(scope) {
					set((state) => {
						if (state.editScope !== null || state.saveSession || state.isCloudSyncing) return {};
						const view = state.views[scope];
						return {
							activeView: scope,
							editScope: scope,
							editSession: {},
							editSnapshot: view,
							hasOverwrittenResources: false,
							widgetEdit: null,
							widgetResize: null,
							history: [],
							future: [],
						};
					});
				},

				beginSave() {
					const { editSession, saveSession } = get();
					if (!editSession || saveSession) return null;
					set({ saveSession: editSession });
					return editSession;
				},

				finishSave(session) {
					if (get().saveSession === session) set({ saveSession: null });
				},

				commitEdit() {
					set((state) => {
						const personalViewChanged =
							state.editScope === "personal" &&
							state.editSnapshot !== null &&
							(state.hasOverwrittenResources ||
								!isSameLayoutSnapshot(state.views.personal, state.editSnapshot));
						const hasPersonalOverride = state.hasPersonalOverride || personalViewChanged;
						const views = { ...state.views, [state.activeView]: { sections: selectHomeSections(state) } };
						if (state.editScope === "global" && !hasPersonalOverride) {
							views.personal = { sections: markSharedWidgets(views.global.sections) };
						}
						return {
							editScope: null,
							editSession: null,
							editSnapshot: null,
							hasOverwrittenResources: false,
							history: [],
							future: [],
							selectedWidget: null,
							widgetEdit: null,
							widgetResize: null,
							hasPersonalOverride,
							views,
						};
					});
				},

				cancelEdit() {
					set((state) => {
						if (!state.editSnapshot)
							return {
								editScope: null,
								editSession: null,
								editSnapshot: null,
								hasOverwrittenResources: false,
								history: [],
								future: [],
								selectedWidget: null,
								widgetEdit: null,
								widgetResize: null,
							};
						return {
							editScope: null,
							editSession: null,
							editSnapshot: null,
							hasOverwrittenResources: false,
							history: [],
							future: [],
							selectedWidget: null,
							widgetEdit: null,
							widgetResize: null,
							views: { ...state.views, [state.activeView]: state.editSnapshot },
						};
					});
				},

				hasUnsavedLayoutChanges() {
					const state = get();
					const { editSnapshot } = state;
					if (!editSnapshot) return false;
					return (
						state.hasOverwrittenResources ||
						!isSameLayoutSnapshot(state.views[state.activeView], editSnapshot)
					);
				},

				hasUnsavedChanges() {
					const state = get();
					return state.hasUnsavedLayoutChanges() || selectHomeFavoriteOrder(state) !== undefined;
				},

				markWidgetResourceOverwritten(id, workspacePath, session) {
					set((state) => {
						if (
							!session ||
							!workspacePath ||
							state.editSession !== session ||
							state.workspacePath !== workspacePath
						)
							return {};
						const widget = widgetOps.findWidget(state.views[state.activeView].sections, id);
						return widget?.widget === "content" && !widget.shared ? { hasOverwrittenResources: true } : {};
					});
				},

				canUndo() {
					return get().history.length > 0;
				},

				undo() {
					set((state) => {
						if (state.saveSession || state.history.length === 0) return {};
						const prevSnapshot = state.history[state.history.length - 1];
						const currentSnapshot = state.views[state.activeView];
						return {
							history: state.history.slice(0, -1),
							widgetEdit: state.widgetEdit && { ...state.widgetEdit, historyPushed: false },
							widgetResize: null,
							future: [...state.future, currentSnapshot].slice(-UNDO_HISTORY_LIMIT),
							views: {
								...state.views,
								[state.activeView]: prevSnapshot,
							},
						};
					});
				},

				canRedo() {
					return get().future.length > 0;
				},

				redo() {
					set((state) => {
						if (state.saveSession || state.future.length === 0) return {};
						const nextSnapshot = state.future[state.future.length - 1];
						const currentSnapshot = state.views[state.activeView];
						return {
							future: state.future.slice(0, -1),
							widgetEdit: state.widgetEdit && { ...state.widgetEdit, historyPushed: false },
							widgetResize: null,
							history: [...state.history, currentSnapshot].slice(-UNDO_HISTORY_LIMIT),
							views: {
								...state.views,
								[state.activeView]: nextSnapshot,
							},
						};
					});
				},

				setHomeHref(homeHref) {
					set({ homeHref });
				},

				setSections(sections) {
					setLayout(() => sections);
				},

				setFavoriteOrder(order, savedOrder) {
					set((state) => {
						const previous = state.views[state.activeView];
						const favoriteOrder = isEqual(order, savedOrder) ? undefined : order;
						if (state.editScope === null || isEqual(previous.favoriteOrder, favoriteOrder)) return {};
						return {
							history: [...state.history, previous].slice(-UNDO_HISTORY_LIMIT),
							future: [],
							widgetEdit: state.widgetEdit && { ...state.widgetEdit, historyPushed: false },
							views: { ...state.views, [state.activeView]: { ...previous, favoriteOrder } },
						};
					});
				},

				addGroup() {
					setLayout((sections) => sectionOps.addGroup(sections, t("new-section")));
				},

				setGroupTitle(key, title) {
					setLayout((sections) => sectionOps.setGroupTitle(sections, key, title));
				},

				deleteGroup(key) {
					setLayout((sections) => sectionOps.deleteGroup(sections, key));
				},

				convertSectionToFolder(key) {
					setLayout((sections) => sectionOps.convertSectionToFolder(sections, key));
				},

				convertFolderToSection(folderId) {
					setLayout((sections) => folderOps.convertFolderToSection(sections, folderId));
				},

				deleteFolder(folderId) {
					setLayout((sections) => folderOps.deleteFolder(sections, folderId));
				},

				renameFolder(folderId, title) {
					setLayout((sections) => folderOps.renameFolder(sections, folderId, title));
				},

				removeFromFolder(sectionId, folderId, catalogName) {
					setLayout((sections) => folderOps.removeFromFolder(sections, sectionId, folderId, catalogName));
				},

				reorderFolderItems(sectionId, folderId, newOrder) {
					setLayout((sections) => folderOps.reorderFolderItems(sections, sectionId, folderId, newOrder));
				},

				selectWidget(id) {
					set((state) =>
						state.selectedWidget?.id === id || isSharedWidget(state, id) ? {} : { selectedWidget: { id } },
					);
				},

				deselectWidget() {
					set({ selectedWidget: null });
				},

				addWidget(kind) {
					const widget = widgetOps.createWidget(kind);
					setLayout((sections) => widgetOps.addWidget(sections, widget));
					return widget.id;
				},

				beginWidgetEdit(id) {
					set((state) =>
						state.editScope === null || isSharedWidget(state, id) || state.widgetEdit?.id === id
							? {}
							: { widgetEdit: { id, historyPushed: false } },
					);
				},
				endWidgetEdit(id) {
					set((state) => (state.widgetEdit?.id === id ? { widgetEdit: null } : {}));
				},
				updateWidget(id, update) {
					set((state) => {
						if (state.editScope === null || isSharedWidget(state, id)) return {};
						const previous = state.views[state.activeView];
						const sections = widgetOps.updateWidgetProps(previous.sections, id, update);
						if (isSameSections(sections, previous.sections)) return {};
						const session = state.widgetEdit?.id === id ? state.widgetEdit : null;
						return {
							history: session?.historyPushed
								? state.history
								: [...state.history, previous].slice(-UNDO_HISTORY_LIMIT),
							future: [],
							widgetEdit: session ? { ...session, historyPushed: true } : null,
							views: { ...state.views, [state.activeView]: { ...previous, sections } },
						};
					});
				},

				removeWidget(id) {
					if (isSharedWidget(get(), id)) return;
					setLayout((sections) => widgetOps.removeWidget(sections, id));
					set((state) => ({
						...(state.selectedWidget?.id === id ? { selectedWidget: null } : {}),
						...(state.widgetEdit?.id === id ? { widgetEdit: null } : {}),
					}));
				},

				beginWidgetResize() {
					set((state) => ({
						widgetEdit: state.widgetEdit && { ...state.widgetEdit, historyPushed: false },
						widgetResize: { origin: state.views[state.activeView], historyPushed: false },
					}));
				},

				resizeWidgetLive(id, size, cols, isDrawn) {
					set((state) => {
						const session = state.widgetResize;
						if (!session || state.editScope === null || isSharedWidget(state, id)) return {};
						const sections = widgetOps.resizeWidget(session.origin.sections, id, size, cols, isDrawn);
						if (isSameSections(sections, state.views[state.activeView].sections)) return {};
						return {
							history: session.historyPushed
								? state.history
								: [...state.history, session.origin].slice(-UNDO_HISTORY_LIMIT),
							future: [],
							widgetResize: { ...session, historyPushed: true },
							views: {
								...state.views,
								[state.activeView]: { ...state.views[state.activeView], sections },
							},
						};
					});
				},

				endWidgetResize() {
					set((state) => {
						const session = state.widgetResize;
						const isBackToOrigin =
							session?.historyPushed &&
							isSameLayoutSnapshot(state.views[state.activeView], session.origin);
						return {
							widgetResize: null,
							...(isBackToOrigin ? { history: state.history.slice(0, -1) } : {}),
						};
					});
				},
			};
		},
		{
			name: "homepage-layout-active-view",
			partialize: (state) => ({ activeView: state.activeView }),
		},
	),
);
