import { type Editor, isNodeSelection, isTextSelection, posToDOMRect } from "@tiptap/core";
import { type EditorState, NodeSelection, Plugin, PluginKey } from "@tiptap/pm/state";
import type { EditorView } from "@tiptap/pm/view";
import tippy, { type Instance, type Props } from "tippy.js";

// A transaction with this meta re-checks the menu although neither the selection nor the document changed.
export const BUBBLE_MENU_REFRESH_META = "bubbleMenuRefresh";

export interface BubbleMenuPluginProps {
	/**
	 * The plugin key.
	 * @type {PluginKey | string}
	 * @default 'bubbleMenu'
	 */
	pluginKey: PluginKey | string;

	/**
	 * The editor instance.
	 */
	editor: Editor;

	/**
	 * The DOM element that contains your menu.
	 * @type {HTMLElement}
	 * @default null
	 */
	element: HTMLElement;

	/**
	 * The options for the tippy.js instance.
	 * @see https://atomiks.github.io/tippyjs/v6/all-props/
	 */
	tippyOptions?: Partial<Props>;

	/**
	 * The delay in milliseconds before the menu should be updated.
	 * This can be useful to prevent performance issues.
	 * @type {number}
	 * @default 250
	 */
	updateDelay?: number;

	/**
	 * A source whose changes re-evaluate a hidden menu over a selected node.
	 * Call refresh(true) to recheck visibility for any selection. Returns the unsubscribe function.
	 */
	refreshOn?: (refresh: (force?: boolean) => void) => () => void;

	/**
	 * A function that determines whether the menu should be shown or not.
	 * If this function returns `false`, the menu will be hidden, otherwise it will be shown.
	 */
	shouldShow?:
		| ((props: {
				editor: Editor;
				element: HTMLElement;
				view: EditorView;
				state: EditorState;
				oldState?: EditorState;
				from: number;
				to: number;
		  }) => boolean)
		| null;
}

export type BubbleMenuViewProps = BubbleMenuPluginProps & {
	view: EditorView;
};

export class CustomBubbleMenuView {
	public editor: Editor;

	public element: HTMLElement;

	public view: EditorView;

	public tippy: Instance | undefined;

	public tippyOptions?: Partial<Props>;

	public updateDelay: number;

	private _updateDebounceTimer: number | undefined;

	private _isVisible: boolean = false;
	private _refreshKey: PluginKey<number> | null = null;
	private _dismissedSelection: EditorState["selection"] | null = null;
	private _unsubscribeRefresh: (() => void) | undefined;

	public shouldShow: Exclude<BubbleMenuPluginProps["shouldShow"], null> = ({ view, state, from, to }) => {
		const { doc, selection } = state;
		const { empty } = selection;

		// Sometime check for `empty` is not enough.
		// Doubleclick an empty paragraph returns a node size of 2.
		// So we check also for an empty text size.
		const isEmptyTextBlock = !doc.textBetween(from, to).length && isTextSelection(state.selection);

		// When clicking on a element inside the bubble menu the editor "blur" event
		// is called and the bubble menu item is focussed. In this case we should
		// consider the menu as part of the editor and keep showing the menu
		const isChildOfMenu = this.element.contains(document.activeElement);

		const hasEditorFocus = view.hasFocus() || isChildOfMenu;

		if (!hasEditorFocus || empty || isEmptyTextBlock || !this.editor.isEditable) {
			return false;
		}

		return true;
	};

	constructor({
		editor,
		element,
		view,
		tippyOptions = {},
		updateDelay = 250,
		shouldShow,
		pluginKey,
		refreshOn,
	}: BubbleMenuViewProps) {
		this.editor = editor;
		if (pluginKey instanceof PluginKey) this._refreshKey = pluginKey;
		this.element = element;
		this.view = view;
		this.updateDelay = updateDelay;

		if (shouldShow) {
			this.shouldShow = shouldShow;
		}

		this.view.dom.addEventListener("dragstart", this.dragstartHandler);
		this.view.dom.addEventListener("click", this.clickHandler);
		window.addEventListener("keydown", this.onKeydownHandler, { capture: true });
		this._unsubscribeRefresh = refreshOn?.(this.refreshHandler);
		this.tippyOptions = tippyOptions;
		// Detaches menu content from its current parent
		this.element.remove();
		this.element.style.visibility = "visible";
	}

	refreshHandler = (force = false) => {
		if (this.editor.isDestroyed) return;
		if (!force && (this._isVisible || !(this.view.state.selection instanceof NodeSelection))) return;
		this.updateHandler(this.view, true, false);
	};

	dragstartHandler = () => {
		this.hide();
	};

	// Clicking the node that is already selected leaves the selection as it was, so no update would bring the menu back.
	// That holds for a menu dismissed by Escape and for one that never showed: a node view registers its toolbar actions
	// after the selection moves onto it, and the update that ran in between found nothing to show.
	// A click elsewhere can arrive before ProseMirror reads the new selection from the DOM, so only the selected node counts.
	clickHandler = (event: MouseEvent) => {
		const { selection } = this.view.state;
		const isDismissed = !!this._dismissedSelection?.eq(selection);
		if (!isDismissed && (this._isVisible || !(selection instanceof NodeSelection))) return;
		const selected = this.view.nodeDOM(selection.from);
		if (!(selected instanceof Element) || !selected.contains(event.target as Element)) return;
		this._dismissedSelection = null;
		this.updateHandler(this.view, true, false);
	};

	onKeydownHandler = (event: KeyboardEvent) => {
		if (!this._isVisible || !this._isFromEditorOrMenu(event)) return;
		const hasFocusGuard = document.body.querySelector("[data-radix-focus-guard]");

		if (event.key === "Escape" && !hasFocusGuard) {
			event.preventDefault();
			event.stopPropagation();
			this._dismissedSelection = this.view.state.selection;
			this.hide();
		}
	};

	private _isFromEditorOrMenu(event: KeyboardEvent) {
		const target = event.target;
		if (target === document.body || target === document.documentElement) return true;
		return target instanceof Node && (this.view.dom.contains(target) || this.element.contains(target));
	}

	createTooltip() {
		const editorElement = this.editor.view.dom;
		const editorIsAttached = !!editorElement.parentElement;

		if (this.tippy || !editorIsAttached) {
			return;
		}

		this.tippy = tippy(editorElement, {
			duration: 0,
			getReferenceClientRect: null,
			content: this.element,
			interactive: true,
			trigger: "manual",
			placement: "top",
			hideOnClick: "toggle",
			...this.tippyOptions,
		});
	}

	update(view: EditorView, oldState?: EditorState) {
		const { state } = view;
		const isRangeSelection =
			state.selection.from !== state.selection.to && !(state.selection instanceof NodeSelection);

		if (!view.editable && this._isVisible) {
			this.hide();
			return;
		}

		if (this._isRefreshRequested(state, oldState)) {
			this.updateHandler(view, true, false, oldState);
			return;
		}

		if (this.updateDelay > 0 && isRangeSelection) {
			this.handleDebouncedUpdate(view, oldState);
			return;
		}

		const selectionChanged = !oldState?.selection.eq(view.state.selection);
		const docChanged = !oldState?.doc.eq(view.state.doc);

		this.updateHandler(view, selectionChanged, docChanged, oldState);
	}

	private _isRefreshRequested(state: EditorState, oldState?: EditorState) {
		if (!this._refreshKey || !oldState) return false;
		return this._refreshKey.getState(state) !== this._refreshKey.getState(oldState);
	}

	handleDebouncedUpdate = (view: EditorView, oldState?: EditorState) => {
		const selectionChanged = !oldState?.selection.eq(view.state.selection);
		const docChanged = !oldState?.doc.eq(view.state.doc);

		if (!selectionChanged && !docChanged) {
			return;
		}

		if (this._updateDebounceTimer) {
			clearTimeout(this._updateDebounceTimer);
		}

		this._updateDebounceTimer = window.setTimeout(() => {
			this.updateHandler(view, selectionChanged, docChanged, oldState);
		}, this.updateDelay);
	};

	updateHandler = (view: EditorView, selectionChanged: boolean, docChanged: boolean, oldState?: EditorState) => {
		const { state, composing } = view;
		const { selection } = state;
		if (this._dismissedSelection?.eq(selection)) return;
		this._dismissedSelection = null;

		const isSame = !selectionChanged && !docChanged;

		if (composing || isSame) {
			return;
		}

		this.createTooltip();

		// support for CellSelections
		const { ranges } = selection;
		const from = Math.min(...ranges.map((range) => range.$from.pos));
		const to = Math.max(...ranges.map((range) => range.$to.pos));

		const shouldShow = this.shouldShow?.({
			editor: this.editor,
			element: this.element,
			view,
			state,
			oldState,
			from,
			to,
		});

		if (!shouldShow) {
			this.hide();

			return;
		}

		this.tippy?.setProps({
			getReferenceClientRect:
				this.tippyOptions?.getReferenceClientRect ||
				(() => {
					if (isNodeSelection(state.selection)) {
						let node = view.nodeDOM(from) as HTMLElement;

						if (node) {
							const nodeViewWrapper = node.dataset.nodeViewWrapper
								? node
								: node.querySelector("[data-node-view-wrapper]");

							if (nodeViewWrapper) {
								node = nodeViewWrapper.firstChild as HTMLElement;
							}

							if (node) {
								return node.getBoundingClientRect();
							}
						}
					}

					return posToDOMRect(view, from, to);
				}),
		});

		this.show();
	};

	show() {
		this._isVisible = true;
		this.tippy?.show();
	}

	hide() {
		this._isVisible = false;
		this.tippy?.hide();
	}

	destroy() {
		clearTimeout(this._updateDebounceTimer);
		this._unsubscribeRefresh?.();
		this.tippy?.destroy();
		this.view.dom.removeEventListener("dragstart", this.dragstartHandler);
		this.view.dom.removeEventListener("click", this.clickHandler);
		window.removeEventListener("keydown", this.onKeydownHandler, { capture: true });
	}
}

export const CustomBubbleMenuPlugin = (options: BubbleMenuPluginProps) => {
	const key: PluginKey<number> =
		typeof options.pluginKey === "string" ? new PluginKey(options.pluginKey) : options.pluginKey;
	return new Plugin({
		key,
		state: {
			init: () => 0,
			apply: (tr, refreshes: number) => (tr.getMeta(BUBBLE_MENU_REFRESH_META) ? refreshes + 1 : refreshes),
		},
		view: (view) => new CustomBubbleMenuView({ view, ...options, pluginKey: key }),
	});
};
