import ArticleUpdaterService from "@components/Article/ArticleUpdater/ArticleUpdaterService";
import type PageDataContext from "@core/Context/PageDataContext";
import type { ClientCatalogProps } from "@core/SitePresenter/SitePresenter";
import type ApiUrlCreator from "@core-ui/ApiServices/ApiUrlCreator";
import FetchService from "@core-ui/ApiServices/FetchService";
import ArticleRefService from "@core-ui/ContextServices/ArticleRef";
import PageDataContextService from "@core-ui/ContextServices/PageDataContext";
import {
	ExistingResourceStoreProvider,
	ResourceServiceContext,
} from "@core-ui/ContextServices/ResourceService/store/ResourceStore.provider";
import debounceFunction from "@core-ui/debounceFunction";
import { ApiUrlCreatorStoreProvider } from "@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider";
import { CatalogStoreProvider } from "@core-ui/stores/CatalogPropsStore/CatalogPropsStore.provider";
import ProseMirrorDiffLineComponent from "@ext/git/core/Diff/components/ProseMirrorDiffLine";
import caretInText from "@ext/git/core/Diff/logic/caretInText";
import collapseDeleted from "@ext/git/core/Diff/logic/collapseDeleted";
import deletedRestore from "@ext/git/core/Diff/logic/deletedRestore";
import diffColumnAxis from "@ext/git/core/Diff/logic/diffColumnAxis";
import inlineComponentChanges, { inlineComponentChangesKey } from "@ext/git/core/Diff/logic/inlineComponentChanges";
import insertedText from "@ext/git/core/Diff/logic/insertedText";
import linkChanges, { linkChangesKey } from "@ext/git/core/Diff/logic/linkChanges";
import markChangedTabs from "@ext/git/core/Diff/logic/markChangedTabs";
import type { ProseMirrorDiffLine } from "@ext/git/core/Diff/logic/model/ProseMirrorDiffLine";
import type { MovedMarker } from "@ext/git/core/Diff/logic/movedMarkers";
import movedMarkersPlugin, { movedMarkersKey } from "@ext/git/core/Diff/logic/movedMarkersPlugin";
import onlyChanges, { visiblePos } from "@ext/git/core/Diff/logic/onlyChanges";
import { restoreInserted, restoreModified } from "@ext/git/core/Diff/logic/restoreChange";
import spansPastBlock from "@ext/git/core/Diff/logic/spansPastBlock";
import type { TreeReadScope } from "@ext/git/core/GitCommands/model/GitCommandsModel";
import t from "@ext/localization/locale/translate";
import type { GitConflictResolution } from "@ext/markdown/elements/gitConflict/edit/logic/gitConflictDocument";
import { type EditorContextValue, getEditorContext } from "@ext/markdown/elementsUtils/editorContext/EditorContext";
import { getCachedSetting } from "@ext/settings/logic/cachedSettingsStore";
import type { DiffChange } from "@gaurussel/tiptap-diff-utility";
import { type Editor, Extension } from "@tiptap/core";
import type { PluginView } from "@tiptap/pm/state";
import { toast } from "@ui-kit/Toast";
import { TooltipProvider } from "@ui-kit/Tooltip";
import { Plugin, PluginKey } from "prosemirror-state";
import type { MutableRefObject, ReactElement } from "react";
import { createRoot, type Root } from "react-dom/client";

export const DIFF_DEBOUNCE_DELAY = 300;

export interface DiffExtensionProps {
	articleRef: MutableRefObject<HTMLDivElement>;
	apiUrlCreator: ApiUrlCreator;
	articlePath: string;
	isLeftPinned: boolean;
	oldScope: TreeReadScope;
	newScope: TreeReadScope;
	pageDataContext: PageDataContext;
	catalogProps: ClientCatalogProps;
	collapseDeleted?: boolean;
}

export interface DiffExtensionStore {
	diffLines: ProseMirrorDiffLine[];
	movedMarkers: MovedMarker[];
	changes: DiffChange[];
	isLeftPinned: boolean;
	// Read at use time, not captured at creation: the live editor enables compare after mount.
	articlePath: string;
	oldScope: TreeReadScope;
	newScope: TreeReadScope;
}

export interface DiffContext {
	articlePath: string;
	oldScope: TreeReadScope;
	newScope: TreeReadScope;
}

declare module "@tiptap/core" {
	interface Storage {
		diffLines: DiffExtensionStore;
	}

	interface Commands<ReturnType> {
		diffLines: {
			updateDiffLinesModel: (diffLines: ProseMirrorDiffLine[]) => ReturnType;
			updateDiffChanges: (changes: DiffChange[]) => ReturnType;
			updateMovedMarkers: (markers: MovedMarker[]) => ReturnType;
			updateDiffContext: (context: DiffContext) => ReturnType;
			updateIsLeftPinned: (isLeftPinned: boolean, triggerUpdate?: boolean) => ReturnType;
		};
	}
}

type LayerOrigin = { left: number; top: number; textLeft: number };
type LineGeometry = { top: number; left: number; height: number; hidden?: boolean };

type LineInputs = {
	apiUrlCreator: ApiUrlCreator;
	articlePath: string;
	articleRef: HTMLDivElement;
	catalogProps: ClientCatalogProps;
	diffLine: ProseMirrorDiffLine;
	height: number;
	left: number | string;
	oldScope: TreeReadScope;
	pageDataContext: PageDataContext;
	resourceService: EditorContextValue["resourceService"];
	resourceStore: EditorContextValue["resourceStore"];
	top: number;
};

type RenderEntry = { root: Root; element: HTMLElement; inputs?: LineInputs };

const sameLineInputs = (left: LineInputs, right: LineInputs) =>
	(Object.keys(left) as (keyof LineInputs)[]).every((key) => left[key] === right[key]);

const createLayer = () => {
	const layer = document.createElement("div");
	layer.className = "diff-lines-layer";
	Object.assign(layer.style, { position: "relative", zIndex: "1", height: "0" });
	return layer;
};

class DiffLines implements PluginView {
	// Per instance: a shared key lets one editor's late call silently cancel another's.
	private readonly _debounceSymbol = Symbol();
	private readonly _diffLinesStratchPixels = -1;
	private readonly _tableLineInset = 6;
	private readonly _deletedDiffLineHeight = 5;

	private _layer: HTMLDivElement | null = null;

	private static _editorRenderData: Map<Editor, RenderEntry[]> = new Map();
	private _onEditorDestroyBounded: () => void;
	private _extensionStore: DiffExtensionStore;

	private _resizeObserver: ResizeObserver | null = null;
	private _frame: number | null = null;
	private _cancelUpdate: () => void = () => {};
	private _renderedDiffLines: ProseMirrorDiffLine[] | null = null;
	private readonly _observedWrappers = new Set<Element>();

	constructor(private _editor: Editor) {
		this._onEditorDestroyBounded = this._onEditorDestroy.bind(this);
		this._editor.on("destroy", this._onEditorDestroyBounded);
		this._extensionStore = this._editor.storage.diffLines;

		if (typeof ResizeObserver !== "undefined") {
			this._resizeObserver = new ResizeObserver(() => this._scheduleFrame());
			this._resizeObserver.observe(this._editor.view.dom);
		}
	}

	private _getLayer(): HTMLDivElement | null {
		const dom = this._editor.view.dom;
		const parent = dom.parentElement;
		if (!parent) return null;
		if (this._layer?.parentElement !== parent) {
			this._layer ??= createLayer();
			parent.insertBefore(this._layer, dom);
		}
		return this._layer;
	}

	private _articleRef(): HTMLDivElement {
		return getEditorContext(this._editor).articleRef?.current;
	}

	update() {
		if (this._extensionStore.diffLines !== this._renderedDiffLines) {
			this._cancelUpdate();
			this._scheduleFrame();
			return;
		}
		this._cancelUpdate = debounceFunction(this._debounceSymbol, this._update.bind(this), DIFF_DEBOUNCE_DELAY);
	}

	private _scheduleFrame() {
		if (this._frame !== null) return;
		this._frame = requestAnimationFrame(() => {
			this._frame = null;
			this._update();
		});
	}

	destroy() {
		this._cancelUpdate();
		this._resizeObserver?.disconnect();
		this._resizeObserver = null;
		if (this._frame !== null) cancelAnimationFrame(this._frame);
		this._frame = null;
		this._observedWrappers.clear();
		this._editor.off("destroy", this._onEditorDestroyBounded);
	}

	private _update() {
		if (this._editor.isDestroyed) return;
		const layer = this._getLayer();
		if (!layer) return;

		const diffLines = this._extensionStore.diffLines;
		this._renderedDiffLines = diffLines;

		let renderData = this._getRenderData();

		if (diffLines?.length > renderData?.length) {
			this._addNewRenderData(diffLines.length - renderData.length);
		} else if (diffLines?.length < renderData?.length) {
			this._removeOldRenderData(renderData.length - diffLines.length);
		}

		renderData = this._getRenderData();
		this._observeWidthWrappers();
		const geometry = this._measure(layer, diffLines);
		markChangedTabs(this._editor.view, diffLines ?? []);

		const { apiUrlCreator, pageDataContext, catalogProps, resourceService, resourceStore } = getEditorContext(
			this._editor,
		);
		// Separate React root: without the article's resource service and store, images in the
		// old version crash into the error boundary or stay skeletons.
		const withStore = (children: ReactElement) =>
			resourceStore ? (
				<ExistingResourceStoreProvider store={resourceStore}>{children}</ExistingResourceStoreProvider>
			) : (
				children
			);
		const withResources = (children: ReactElement) =>
			withStore(
				resourceService ? (
					<ResourceServiceContext.Provider value={resourceService}>
						{children}
					</ResourceServiceContext.Provider>
				) : (
					children
				),
			);
		const articleRef = this._articleRef();

		renderData.forEach((rootData, idx) => {
			const diffLine = diffLines[idx];
			const { top, left, height, hidden } = geometry[idx];
			rootData.element.hidden = !!hidden;
			const uniqueKey = `${diffLine.pos.from}-${diffLine.pos.to}`;
			const inputs: LineInputs = {
				apiUrlCreator,
				articlePath: this._extensionStore.articlePath,
				articleRef,
				catalogProps,
				diffLine,
				height,
				left,
				oldScope: this._extensionStore.oldScope,
				pageDataContext,
				resourceService,
				resourceStore,
				top,
			};
			if (rootData.inputs && sameLineInputs(rootData.inputs, inputs)) return;
			rootData.inputs = inputs;

			// Navigation finds the target line by this attribute.
			const from = String(diffLine.pos.from);
			if (rootData.element.dataset.from !== from) rootData.element.dataset.from = from;
			// A decision shares its block with the marks of the change it is about: the stripe that
			// opens the window has to be the one the click reaches.
			const zIndex = diffLine.type === "conflict" ? "1" : "";
			if (rootData.element.style.zIndex !== zIndex) rootData.element.style.zIndex = zIndex;

			rootData.root.render(
				withResources(
					<TooltipProvider>
						<PageDataContextService.Provider value={pageDataContext}>
							<CatalogStoreProvider data={catalogProps}>
								<ApiUrlCreatorStoreProvider value={apiUrlCreator}>
									<ArticleRefService.Provider value={articleRef}>
										<ProseMirrorDiffLineComponent
											articlePath={this._extensionStore.articlePath}
											diffLine={diffLine}
											height={height}
											key={uniqueKey}
											left={left}
											oldScope={this._extensionStore.oldScope}
											onConflictOpenChange={this._getOnConflictOpenChange(diffLine)}
											onDiscard={this._getOnDiscard(diffLine)}
											onResolveConflict={this._getOnResolveConflict(diffLine)}
											top={top}
										/>
									</ArticleRefService.Provider>
								</ApiUrlCreatorStoreProvider>
							</CatalogStoreProvider>
						</PageDataContextService.Provider>
					</TooltipProvider>,
				),
			);
		});
	}

	// A wide table spreads past the text column once its widths apply, without resizing the editor.
	private _observeWidthWrappers() {
		const observer = this._resizeObserver;
		if (!observer) return;
		const wrappers = new Set(this._editor.view.dom.querySelectorAll(".width-wrapper"));
		this._observedWrappers.forEach((wrapper) => {
			if (wrappers.has(wrapper)) return;
			observer.unobserve(wrapper);
			this._observedWrappers.delete(wrapper);
		});
		wrappers.forEach((wrapper) => {
			if (this._observedWrappers.has(wrapper)) return;
			observer.observe(wrapper);
			this._observedWrappers.add(wrapper);
		});
	}

	private _measure(layer: HTMLElement, diffLines: ProseMirrorDiffLine[]): LineGeometry[] {
		const origin = this._origin(layer);
		const axis = this._columnAxis();
		return diffLines.map((diffLine) => this._geometry(diffLine, origin, axis));
	}

	private _getOnDiscard(diffLine: ProseMirrorDiffLine) {
		if (!this._editor.isEditable) return;
		if (diffLine.type === "added") {
			const { pos } = diffLine;
			if (!restoreInserted(this._editor.state, pos)) return;
			return () => {
				if (!this._editor.isEditable) return;
				const tr = restoreInserted(this._editor.state, pos);
				if (tr) this._editor.view.dispatch(tr);
			};
		}
		if (diffLine.type !== "modified" || !diffLine.oldNode) return;
		const { oldNode, pos } = diffLine;
		if (!restoreModified(this._editor.state, pos, oldNode)) return;
		return () => {
			if (!this._editor.isEditable) return;
			const tr = restoreModified(this._editor.state, pos, oldNode);
			if (tr) this._editor.view.dispatch(tr);
		};
	}

	private _getOnResolveConflict(diffLine: ProseMirrorDiffLine) {
		if (diffLine.type !== "conflict") return;
		if (diffLine.deletion)
			return (resolution: GitConflictResolution) => this._resolveArticleDispute("deletion", resolution);
		if (diffLine.property)
			return (resolution: GitConflictResolution) =>
				this._resolveArticleDispute({ property: diffLine.property }, resolution);

		return (resolution: GitConflictResolution) => {
			if (this._editor.isDestroyed) return;
			const node = this._editor.state.doc.nodeAt(diffLine.pos.from);
			if (node?.type.name !== "gitConflict") return;
			this._editor.view.dispatch(
				this._editor.state.tr.setNodeMarkup(diffLine.pos.from, undefined, { ...node.attrs, resolution }),
			);
		};
	}

	private async _resolveArticleDispute(
		dispute: "deletion" | { property: string },
		resolution: GitConflictResolution,
	): Promise<void> {
		if (resolution !== "mine" && resolution !== "incoming") return;
		if (this._editor.isDestroyed) return;

		const { apiUrlCreator } = getEditorContext(this._editor);
		const response = await FetchService.fetch(apiUrlCreator.resolveArticleDispute(dispute, resolution));
		// The reader clicked and the server refused: returning in silence leaves the article exactly as
		// it was, with nothing to say why.
		if (!response.ok) {
			toast(t("diff.conflict.error.not-resolved"), { status: "error" });
			return;
		}

		await ArticleUpdaterService.update(apiUrlCreator);
	}

	private _getOnConflictOpenChange(diffLine: ProseMirrorDiffLine) {
		if (diffLine.type !== "conflict") return;
		return (open: boolean) => {
			if (this._editor.isDestroyed) return;
			const node = this._editor.view.nodeDOM(diffLine.pos.from);
			if (!(node instanceof HTMLElement)) return;
			if (open) node.dataset.gitConflictOpen = "true";
			else delete node.dataset.gitConflictOpen;
		};
	}

	private _visible(pos: number) {
		return visiblePos(this._editor.state, pos);
	}

	private _origin(layer: HTMLElement): LayerOrigin {
		const dom = this._editor.view.dom;
		const { left, top } = layer.getBoundingClientRect();
		const textLeft = (dom.firstElementChild ?? dom).getBoundingClientRect().left;
		return { left, top, textLeft };
	}

	// `coordsAtPos` at a block end lands in the next block; measure the block box instead.
	private _blockDom(diffLine: ProseMirrorDiffLine): HTMLElement | null {
		if (diffLine.type === "deleted") return null;
		const pos = this._visible(diffLine.pos.from);
		if (pos !== diffLine.pos.from) return null;
		if (spansPastBlock(this._editor.state.doc, diffLine, pos)) return null;
		const dom = this._editor.view.nodeDOM(pos);
		return dom instanceof HTMLElement ? dom : null;
	}

	private _lineElement(diffLine: ProseMirrorDiffLine, dom: HTMLElement | null): HTMLElement | null {
		if (dom) return dom;
		const pos = diffLine.type === "deleted" ? diffLine.insertAfter : diffLine.pos.from;
		const safePos = Math.min(pos, this._editor.state.doc.content.size);
		const { node } = this._editor.view.domAtPos(this._visible(safePos));
		return node instanceof HTMLElement ? node : node.parentElement;
	}

	private static _isInHiddenTab(element: HTMLElement | null): boolean {
		const tab =
			element?.closest<HTMLElement>(".tab") ??
			(element?.classList.contains("node-tab") ? element.querySelector<HTMLElement>(".tab") : null);
		if (!tab) return false;
		if (tab.closest('[data-component="tabs"][data-diff-deleted-tab-open="true"]')) return true;
		return getComputedStyle(tab).visibility === "hidden";
	}

	// A wide table bleeds left past the text column (`WidthWrapper`), so the axis moves out with it.
	private static _contentLeft(element: HTMLElement | null, textLeft: number): number {
		const wrapper = element?.closest(".width-wrapper") ?? element?.querySelector(".width-wrapper");
		const content = wrapper?.querySelector("table");
		if (!wrapper || !content) return textLeft;
		const shownLeft = Math.max(wrapper.getBoundingClientRect().left, content.getBoundingClientRect().left);
		return Math.min(textLeft, shownLeft);
	}

	private _geometry(diffLine: ProseMirrorDiffLine, origin: LayerOrigin, axis: number): LineGeometry {
		const dom = this._blockDom(diffLine);
		const element = this._lineElement(diffLine, dom);
		if (DiffLines._isInHiddenTab(element)) return { top: 0, left: 0, height: 0, hidden: true };
		const contentLeft =
			diffLine.type === "deleted" ? origin.textLeft : DiffLines._contentLeft(element, origin.textLeft);
		const left = contentLeft - origin.left + axis - 1.5 + (diffLine.type === "comment" ? 5 : 0);
		const view = this._editor.view;

		if (diffLine.type === "deleted") {
			// `insertAfter` is already the insertion point; do not shift it.
			const safePos = Math.min(diffLine.insertAfter, this._editor.state.doc.content.size);
			const top = view.coordsAtPos(this._visible(safePos)).bottom - origin.top;
			return { top, left, height: this._deletedDiffLineHeight };
		}

		if (dom) {
			const rect = dom.getBoundingClientRect();
			const inset = dom.closest("td, th, tr") ? this._tableLineInset : -this._diffLinesStratchPixels;
			return { top: rect.top - origin.top + inset, left, height: rect.height - inset * 2 };
		}

		const coordsStart = view.coordsAtPos(this._visible(diffLine.pos.from));
		const end = Math.min(diffLine.pos.to + 1, this._editor.state.doc.content.size); // +1 to include the last character
		const coordsEnd = view.coordsAtPos(this._visible(end));
		return {
			top: coordsStart.top - origin.top - this._diffLinesStratchPixels,
			left,
			height: coordsEnd.bottom - coordsStart.top + this._diffLinesStratchPixels * 2,
		};
	}

	private _columnAxis(): number {
		return diffColumnAxis(this._editor.view.dom);
	}

	private _addNewRenderData(count: number) {
		const documentFragment = document.createDocumentFragment();
		const renderData = this._getRenderData();
		for (let i = 0; i < count; i++) {
			const diffLineElement = document.createElement("div");
			diffLineElement.dataset.type = "diff-line";
			const root = createRoot(diffLineElement);
			renderData.push({ root, element: diffLineElement });
			documentFragment.appendChild(diffLineElement);
		}
		this._setRenderData(renderData);
		this._getLayer()?.appendChild(documentFragment);
	}

	private _removeOldRenderData(count: number) {
		const renderData = this._getRenderData();
		for (let i = renderData.length - 1; i >= renderData.length - count; i--) {
			const { element, root } = renderData[i];
			root.unmount();
			element.remove();
		}
		renderData.splice(renderData.length - count, count);
		this._setRenderData(renderData);
	}

	private _getRenderData() {
		return DiffLines._editorRenderData.get(this._editor) ?? [];
	}

	private _setRenderData(renderData: RenderEntry[]) {
		DiffLines._editorRenderData.set(this._editor, renderData);
	}

	private _onEditorDestroy() {
		this._removeOldRenderData(this._getRenderData().length);
		DiffLines._editorRenderData.delete(this._editor);
		this._layer?.remove();
	}
}

const DiffExtension = Extension.create<DiffExtensionProps, DiffExtensionStore>({
	name: "diffLines",

	addOptions() {
		return {
			articleRef: null,
			isLeftPinned: true,
			articlePath: null,
			apiUrlCreator: null,
			pageDataContext: null,
			catalogProps: null,
			oldScope: undefined,
			newScope: undefined,
		};
	},

	addStorage() {
		return {
			isLeftPinned: this.options.isLeftPinned,
			diffLines: [],
			movedMarkers: [],
			changes: [],
			articlePath: this.options.articlePath,
			oldScope: this.options.oldScope,
			newScope: this.options.newScope,
		};
	},

	addCommands() {
		return {
			updateDiffLinesModel:
				(diffLines) =>
				({ editor }) => {
					editor.storage.diffLines.diffLines = diffLines;
					return true;
				},
			updateMovedMarkers:
				(markers) =>
				({ editor, tr, dispatch }) => {
					editor.storage.diffLines.movedMarkers = markers;
					// Without the meta the plugin never rebuilds: the model arrives in a doc-preserving transaction.
					if (dispatch) tr.setMeta(movedMarkersKey, true);
					return true;
				},
			updateDiffChanges:
				(changes) =>
				({ editor, tr, dispatch }) => {
					editor.storage.diffLines.changes = changes;
					if (dispatch) tr.setMeta(linkChangesKey, true).setMeta(inlineComponentChangesKey, true);
					return true;
				},
			updateDiffContext:
				(context) =>
				({ editor }) => {
					Object.assign(editor.storage.diffLines, context);
					return true;
				},
			updateIsLeftPinned:
				(isLeftPinned, triggerUpdate = true) =>
				({ editor }) => {
					editor.storage.diffLines.isLeftPinned = isLeftPinned;
					if (triggerUpdate) editor.commands.focus(undefined, { scrollIntoView: false });
					return true;
				},
		};
	},

	addProseMirrorPlugins() {
		return [
			new Plugin({
				key: new PluginKey("diff-lines"),
				view: () => new DiffLines(this.editor),
			}),
			...(this.options.collapseDeleted === false
				? []
				: [
						collapseDeleted(
							() => this.editor.storage.diff?.changes,
							() => getCachedSetting("contentCompare.collapseThreshold"),
						),
					]),
			deletedRestore(() => this.editor.storage.diff?.changes),
			insertedText(() => this.editor.storage.diff?.changes),
			// Canonical set: the library's set misses link href changes.
			linkChanges(() => this.editor.storage.diffLines.changes),
			inlineComponentChanges(() => this.editor.storage.diffLines.changes),
			movedMarkersPlugin(() => this.editor.storage.diffLines.movedMarkers),
			onlyChanges(),
			caretInText(),
		];
	},
});

export default DiffExtension;
