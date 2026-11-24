import type Url from "@core-ui/ApiServices/Types/Url";
import useWatch from "@core-ui/hooks/useWatch";
import type { SearchFragmentInfo } from "@ext/serach/utils/ArticleFragmentCounter/ArticleFragmentCounter";
import { createLinkFocusItem, type FocusItem, FocusItemsCollector } from "@ext/serach/utils/FocusItemsCollector";
import type {
	LinkOpenSideEffectOptions,
	RowSearchResult,
	SearchItemRow,
	SearchItemRowId,
} from "@ext/serach/utils/SearchRowsModel";
import { useCallback, useMemo, useState } from "react";
import type { ArticleRow, ArticleRowExpanderItem, ArticleRowItem, ArticleRowParagraphItem, Row } from "../rowTypes";

const DEFAULT_SHOW_PARAGRAPH = 3;
const HIDDEN_EXPAND_COUNT = 5;
const NO_EXPANDED_GROUPS = new Map<SearchItemRowId, number>();

export interface SearchLinkTarget {
	/** Where to navigate — carries the highlight query. */
	url: Url;
	pathname: string;
	fragmentInfo?: SearchFragmentInfo;
}

export type OnLinkOpen = (target: SearchLinkTarget) => void;

export const searchLinkTarget = (item: { url: Url; openSideEffect: LinkOpenSideEffectOptions }): SearchLinkTarget => ({
	url: item.url,
	pathname: item.openSideEffect.params.pathname,
	fragmentInfo: item.openSideEffect.params.fragmentInfo,
});

export interface UseSearchResultsArgs {
	rows: RowSearchResult[];
	onLinkOpen: OnLinkOpen;
}

export interface UseSearchResultsResult {
	results: Row[];
	focus: SearchFocus;
}

export interface SearchFocus {
	current: FocusItem | undefined;
	/**
	 * Non-zero while the focus is being driven by the keyboard, so the view knows to scroll it into
	 * view. A fresh value on every request, so re-focusing the item already focused still scrolls.
	 */
	keyboardRequest: number;
	/** The focused item is the first result. */
	isFirst: boolean;
	set: (id: SearchItemRowId | undefined) => void;
	/** Focuses the first result from the keyboard; `false` when there are no results. */
	focusFirst: () => boolean;
	move: (delta: number) => void;
	handleKeyDown: (e: { code: string }) => boolean;
}

interface FocusState {
	item: FocusItem | undefined;
	keyboardRequest: number;
}

export const useSearchResults = (args: UseSearchResultsArgs): UseSearchResultsResult => {
	const { rows, onLinkOpen } = args;
	const [expanded, setExpanded] = useState<{ rows: RowSearchResult[]; counts: Map<SearchItemRowId, number> }>();
	const showingMap = expanded?.rows === rows ? expanded.counts : NO_EXPANDED_GROUPS;
	const [focus, setFocus] = useState<FocusState>({ item: undefined, keyboardRequest: 0 });
	const focusItem = focus.item;

	const setFocusItem = useCallback((item: FocusItem | undefined) => {
		setFocus({ item, keyboardRequest: 0 });
	}, []);

	const focusByKeyboard = useCallback((item: FocusItem | undefined) => {
		setFocus((prev) => ({ item, keyboardRequest: prev.keyboardRequest + 1 }));
	}, []);

	const setShowing = useCallback(
		(id: SearchItemRowId, newValue: number) => {
			const newMap = new Map(showingMap);
			newMap.set(id, newValue);
			setExpanded({ rows, counts: newMap });
		},
		[rows, showingMap],
	);

	const { results, focusableCollector } = useMemo(() => {
		const results: Row[] = [];
		const focusableCollector = new FocusItemsCollector();

		for (const row of rows) {
			const type = row.type;
			switch (type) {
				case "catalog": {
					results.push(row);
					focusableCollector.addLinkItem(row, () => {
						onLinkOpen(searchLinkTarget(row));
					});
					break;
				}
				case "article": {
					focusableCollector.addLinkItem(row, () => {
						onLinkOpen(searchLinkTarget(row));
					});
					const items = getArticleRowItems(
						row.id,
						row.items,
						showingMap,
						focusableCollector,
						setShowing,
						setFocusItem,
						focusByKeyboard,
						onLinkOpen,
					);

					const item: ArticleRow = { ...row, items };

					results.push(item);
					break;
				}
				default:
					throw new Error(`Unexpected search result row type ${type}`);
			}
		}

		return { results, focusableCollector };
	}, [rows, showingMap, onLinkOpen, setShowing, setFocusItem, focusByKeyboard]);

	useWatch(() => {
		setFocus((previous) => {
			const item = previous.item?.type === "link" ? focusableCollector.findLink(previous.item.url) : undefined;
			return { item, keyboardRequest: item ? previous.keyboardRequest : 0 };
		});
		setExpanded(undefined);
	}, [rows]);

	const setFocusId = useCallback(
		(id: SearchItemRowId | undefined) => {
			setFocusItem(id ? focusableCollector.get(id) : undefined);
		},
		[focusableCollector, setFocusItem],
	);

	const moveFocus = useCallback(
		(delta: number) => {
			if (!focusItem) return void focusByKeyboard(focusableCollector.first());

			if (focusItem.type === "temp") {
				focusByKeyboard(focusableCollector.getByIndex(focusItem.index + (delta > 0 ? delta - 1 : delta)));
				return;
			}

			focusByKeyboard(focusableCollector.get(focusItem.id, delta));
		},
		[focusItem, focusableCollector, focusByKeyboard],
	);

	const focusFirst = useCallback(() => {
		const first = focusableCollector.first();
		if (first) focusByKeyboard(first);
		return Boolean(first);
	}, [focusableCollector, focusByKeyboard]);

	const handleKeyDown = useCallback(
		(e: { code: string }) => {
			if (e.code === "ArrowUp") {
				moveFocus(-1);
				return true;
			}

			if (e.code === "ArrowDown") {
				moveFocus(1);
				return true;
			}

			if (e.code === "Enter" && focusItem) {
				// The stored item keeps the closures of the render it was collected in; the collector
				// has the current ones, which matters for an expander clicked more than once.
				(focusableCollector.get(focusItem.id) ?? focusItem).onClick();
				return true;
			}

			return false;
		},
		[moveFocus, focusItem, focusableCollector],
	);

	return {
		results,
		focus: {
			current: focusItem,
			keyboardRequest: focus.keyboardRequest,
			isFirst: Boolean(focusItem && focusableCollector.isFirst(focusItem.id)),
			set: setFocusId,
			focusFirst,
			move: moveFocus,
			handleKeyDown,
		},
	};
};

const getArticleRowItems = (
	parentId: SearchItemRowId,
	items: SearchItemRow[],
	showingMap: Map<SearchItemRowId, number>,
	focusableCollector: FocusItemsCollector,
	setShowing: (id: SearchItemRowId, count: number) => void,
	focusByPointer: (item: FocusItem | undefined) => void,
	focusByKeyboard: (item: FocusItem) => void,
	onLinkOpen: OnLinkOpen,
): ArticleRowItem[] => {
	const addHiddenOrExpander = (
		res: ArticleRowItem[],
		paragraphCountBuffer: number,
		showing: number,
		expanderId: SearchItemRowId | undefined,
		hiddens: ArticleRowParagraphItem[],
		enclosingFocusItem?: FocusItem,
	) => {
		if (hiddens.length === 1) {
			const firstHidden = hiddens[0];
			res.push(firstHidden);
			if (firstHidden.focusable)
				focusableCollector.addLinkItem(firstHidden, () => {
					onLinkOpen(searchLinkTarget(firstHidden));
				});

			return true;
		}

		if (!expanderId) return false;
		if (paragraphCountBuffer <= showing) return false;
		const hiddenCount = paragraphCountBuffer - showing;
		const expander: ArticleRowExpanderItem = {
			type: "expander",
			focusable: true,
			id: expanderId,
			count: hiddenCount,
			onClick: () => {
				setShowing(expanderId, showing + HIDDEN_EXPAND_COUNT);
				const firstRevealed = hiddens[0];
				focusByPointer(
					firstRevealed.focusable
						? createLinkFocusItem(firstRevealed, () => onLinkOpen(searchLinkTarget(firstRevealed)))
						: enclosingFocusItem,
				);
			},
		};

		res.push(expander);
		focusableCollector.addItem({
			...expander,
			onClick: () => {
				setShowing(expanderId, showing + HIDDEN_EXPAND_COUNT);

				const keepsHidden = hiddenCount - HIDDEN_EXPAND_COUNT > 1;
				if (keepsHidden) return focusByKeyboard(expander);

				const lastRevealed = hiddens[hiddens.length - 1];
				focusByKeyboard(
					lastRevealed.focusable
						? createLinkFocusItem(lastRevealed, () => {
								onLinkOpen(searchLinkTarget(lastRevealed));
							})
						: {
								type: "temp",
								id: lastRevealed.id,
								index: focusableCollector.getIndex(expanderId),
								onClick: () => {},
							},
				);
			},
		});
		return true;
	};

	const handleItemsRecursively = (
		parentId: SearchItemRowId,
		items: SearchItemRow[],
		enclosingFocusItem?: FocusItem,
	) => {
		const res: ArticleRowItem[] = [];

		let paragraphCountBuffer = 0;
		let expanderId: SearchItemRowId | undefined;
		let showing = DEFAULT_SHOW_PARAGRAPH;
		let hiddens: ArticleRowParagraphItem[] = [];

		const resetParagraphGroup = () => {
			paragraphCountBuffer = 0;
			expanderId = undefined;
			showing = DEFAULT_SHOW_PARAGRAPH;
			hiddens = [];
		};

		const setParagraphGroupStart = (groupStartId: SearchItemRowId) => {
			expanderId = `${parentId}_expand_${groupStartId}`;
			showing = showingMap.get(expanderId) ?? DEFAULT_SHOW_PARAGRAPH;
		};

		items.forEach((item) => {
			const type = item.type;
			switch (type) {
				case "link": {
					const rowItem: ArticleRowParagraphItem = {
						...item,
						focusable: !enclosingFocusItem,
					};
					if (paragraphCountBuffer === 0) setParagraphGroupStart(rowItem.id);
					paragraphCountBuffer++;

					if (paragraphCountBuffer > showing) {
						hiddens.push(rowItem);
						break;
					}

					if (!enclosingFocusItem)
						focusableCollector.addLinkItem(item, () => {
							onLinkOpen(searchLinkTarget(item));
						});

					res.push(rowItem);
					break;
				}
				case "block":
				case "file-block": {
					addHiddenOrExpander(res, paragraphCountBuffer, showing, expanderId, hiddens, enclosingFocusItem);
					resetParagraphGroup();

					const blockFocusItem =
						enclosingFocusItem ??
						focusableCollector.addLinkItem(item, () => onLinkOpen(searchLinkTarget(item)));

					const childrenEnclosingFocusItem = item.type === "file-block" ? blockFocusItem : enclosingFocusItem;

					res.push({
						...item,
						focusable: !enclosingFocusItem,
						childrenFocusable: !childrenEnclosingFocusItem,
						children: handleItemsRecursively(item.id, item.children, childrenEnclosingFocusItem),
					});
					break;
				}
				case "diagram": {
					addHiddenOrExpander(res, paragraphCountBuffer, showing, expanderId, hiddens, enclosingFocusItem);
					resetParagraphGroup();

					const blockFocusItem =
						enclosingFocusItem ??
						focusableCollector.addLinkItem(item, () => onLinkOpen(searchLinkTarget(item)));

					res.push({
						...item,
						focusable: !enclosingFocusItem,
						childrenFocusable: false,
						children: handleItemsRecursively(item.id, item.children, blockFocusItem),
					});
					break;
				}
				default:
					throw new Error(`Unexpected search result row item type ${type}`);
			}
		});

		addHiddenOrExpander(res, paragraphCountBuffer, showing, expanderId, hiddens, enclosingFocusItem);
		return res;
	};

	return handleItemsRecursively(parentId, items);
};
