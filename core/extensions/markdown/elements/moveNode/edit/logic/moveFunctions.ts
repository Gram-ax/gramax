import { listTypes } from "@ext/markdown/elements/joinLists/joinLists";
import getNodeByPos from "@ext/markdown/elementsUtils/getNodeByPos";
import type KeyboardRulesProps from "@ext/markdown/elementsUtils/keyboardShortcuts/model/KeyboardRulesProps";
import type KeyboardShortcut from "@ext/markdown/elementsUtils/keyboardShortcuts/model/KeyboardShortcut";
import type { Editor } from "@tiptap/core";
import { NodeSelection, Selection, type Transaction } from "@tiptap/pm/state";
import { Fragment, type Node } from "prosemirror-model";

type NodesWithParent = { node: Node; pos: number; parent: Node }[];

type NodesWithoutChildren = { node: Node; pos: number }[];

const itemTypes = ["listItem", "taskItem"];

interface MoveProps {
	editor: Editor;
	isUp: boolean;
	anchor: number;
	doc: Node;
	tr: Transaction;
	keepNodeSelection: boolean;
}

// An image alone in a list item is selected as a node: the item has no text to put a cursor in.
const isNodeSelectionInListItem = (selection: Selection) =>
	selection instanceof NodeSelection && itemTypes.includes(selection.$from.parent.type.name);

const setMovedSelection = (tr: Transaction, pos: number, keepNodeSelection: boolean) => {
	const movedNode = keepNodeSelection ? tr.doc.nodeAt(pos) : null;

	tr.setSelection(
		movedNode && NodeSelection.isSelectable(movedNode)
			? NodeSelection.create(tr.doc, pos)
			: Selection.near(tr.doc.resolve(pos)),
	);

	return tr;
};

const getPrevAndNextNodeSize = (doc: Node, position: number) => {
	let prev: Node;
	let nextNodeSize = 0;
	let prevNodeSize = 0;
	let nextState = false;

	doc.content.forEach((n, offset, index) => {
		if (nextState) {
			nextNodeSize = n.nodeSize;
			nextState = false;
		}

		if (offset === position) {
			nextState = true;
			prevNodeSize = prev?.nodeSize;

			if (index === 0) prevNodeSize = 0;
			if (doc.content.childCount === index + 1) nextState = false;
		}

		prev = n;
	});

	return {
		nextNodeSize,
		prevNodeSize,
	};
};

const swapNodes = (
	tr: Transaction,
	pos1: number,
	pos2: number,
	firstNodeSize: number,
	secondNodeSize: number,
	nodeDifference = 0,
) => {
	const range1 = { start: pos1 + nodeDifference, end: pos1 + firstNodeSize };
	const range2 = { start: pos2 + nodeDifference, end: pos2 + secondNodeSize };
	if (!range1 || !range2) return;

	const slice1 = tr.doc.slice(range1.start, range1.end);
	const slice2 = tr.doc.slice(range2.start, range2.end);

	if (range1.start > range2.start) {
		tr.replaceRange(range1.start, range1.end, slice2);
		tr.replaceRange(range2.start, range2.end, slice1);
	} else {
		tr.replaceRange(range2.start, range2.end, slice1);
		tr.replaceRange(range1.start, range1.end, slice2);
	}
};

const getMainListItem = ({ editor }: { editor: Editor }) => {
	const anchor = editor.state.selection.anchor;
	const doc = editor.state.doc;

	const { node: parentNode, position } = getNodeByPos(anchor, doc, (_, parentNode) => parentNode === doc);
	const { childNodes, childLists: childsList } = getChildNodesAndParent(parentNode);

	return { childNodes, childLists: childsList, position, anchor };
};

const getNodesAndPos = ({
	childNodes,
	anchor,
	parentListPos,
}: {
	childNodes: NodesWithoutChildren;
	anchor: number;
	parentListPos: number;
}) => {
	const posInList = anchor - parentListPos;

	let prevPos: number = null;
	let prevForEachPos: number = null;

	let nextNodePos: number = null;
	let curNodePos: number = null;
	let prevNodePos: number = null;

	let nextNode: Node = null;
	let curNode: Node = null;
	let prevNode: Node = null;

	childNodes.forEach(({ pos }) => {
		if (nextNodePos === null && posInList <= pos) {
			nextNodePos = pos;
		}
		if (posInList > prevPos && posInList < pos) {
			curNodePos = prevPos;
			prevNodePos = prevForEachPos;
		}
		if (pos < posInList) {
			curNodePos = pos;
			prevNodePos = prevPos;
		}

		prevForEachPos = prevPos;
		prevPos = pos;
	});

	childNodes.forEach(({ node, pos }) => {
		if (nextNodePos === pos) nextNode = node;
		if (curNodePos === pos) curNode = node;
		if (prevNodePos === pos) prevNode = node;
	});

	return {
		prevNode,
		curNode,
		nextNode,
		prevNodePos,
		curNodePos,
		nextNodePos,
	};
};

function getChildNodesAndParent(parent: Node) {
	const childNodes: NodesWithParent = [];
	const nodesWithoutChildren: NodesWithoutChildren = [];
	const childLists: NodesWithParent = [];

	parent.descendants((node, pos, parent) => {
		if (itemTypes.includes(node.type.name)) childNodes.push({ node, pos, parent });
		if (listTypes.includes(node.type.name)) childLists.push({ node, pos, parent });
	});

	parent.content.forEach((node, pos) => {
		nodesWithoutChildren.push({ node, pos });
	});

	return { childNodes, childLists, nodesWithoutChildren };
}

function getParentPosFromChildList(nodes: NodesWithoutChildren, listItem: Node, pos: number) {
	let parentPos = pos;
	nodes.forEach(({ node, pos }) => {
		if (node === listItem) parentPos += pos;
	});

	return parentPos;
}

const hasLeadingTitle = (doc: Node) => doc.type.spec.content?.startsWith("paragraph ") ?? false;

const detachListItemAndJump = (
	tr: Transaction,
	doc: Node,
	list: Node,
	listStart: number,
	curNode: Node,
	isUp: boolean,
	anchor: number,
	keepNodeSelection: boolean,
): Transaction => {
	if (isUp && hasLeadingTitle(doc) && listStart <= doc.firstChild.nodeSize) return tr;
	const { prevNodeSize, nextNodeSize } = getPrevAndNextNodeSize(doc, listStart);
	const adjacentSize = isUp ? prevNodeSize : nextNodeSize;
	if (!adjacentSize) return tr;

	const otherItems: Node[] = [];
	list.forEach((item: Node) => {
		if (item !== curNode) otherItems.push(item);
	});

	const detached = list.copy(Fragment.from(curNode));

	// Переписываются только пункт и его новое место: остаток списка и соседний узел остаются теми же
	// узлами, и их позиции переживают правку. Пересборка всего диапазона делала бы уцелевший список
	// удаленным для всех, кто следит за позициями, — например, для продолжения нумерации.
	const contentEnd = listStart + list.nodeSize - 1;
	const removed: [number, number] = otherItems.length
		? isUp
			? [listStart + 1, listStart + 1 + curNode.nodeSize]
			: [contentEnd - curNode.nodeSize, contentEnd]
		: [listStart, listStart + list.nodeSize];
	const detachedAt = isUp ? listStart - adjacentSize : listStart + list.nodeSize + adjacentSize;

	// Вставка идет первой, когда она правее удаления: тогда обе позиции берутся из исходного документа.
	if (isUp) tr.delete(removed[0], removed[1]).insert(detachedAt, detached);
	else tr.insert(detachedAt, detached).delete(removed[0], removed[1]);

	// Moving down, a split-off item also passes the old list's closing token and the new list's opening one;
	// a sole item moves together with its list.
	const shift = isUp ? -adjacentSize : adjacentSize + (otherItems.length ? 2 : 0);
	return setMovedSelection(tr, anchor + shift, keepNodeSelection);
};

// The text path below swaps item contents past the item's and its paragraph's opening tokens, which assumes the item
// starts with a paragraph. A node-selected block (an image) may be the item's first child, so whole items swap here.
const swapSelectedNodeItem = ({ isUp, anchor, doc, tr }: MoveProps): Transaction | null => {
	const resolvedPos = doc.resolve(anchor);
	const itemDepth = resolvedPos.depth;
	const list = resolvedPos.node(itemDepth - 1);
	const siblingIndex = resolvedPos.index(itemDepth - 1) + (isUp ? -1 : 1);
	if (siblingIndex < 0 || siblingIndex >= list.childCount) return null;

	const item = resolvedPos.parent;
	const sibling = list.child(siblingIndex);
	const itemStart = resolvedPos.before(itemDepth);
	const from = isUp ? itemStart - sibling.nodeSize : itemStart;
	const to = itemStart + item.nodeSize + (isUp ? 0 : sibling.nodeSize);

	tr.replaceWith(from, to, Fragment.fromArray(isUp ? [item, sibling] : [sibling, item]));
	return setMovedSelection(tr, anchor + (isUp ? -sibling.nodeSize : sibling.nodeSize), true);
};

const swapListItem = (props: MoveProps) => {
	const { editor, isUp, anchor, doc, tr, keepNodeSelection } = props;
	const swapped = isNodeSelectionInListItem(editor.state.selection) ? swapSelectedNodeItem(props) : null;
	if (swapped) return swapped;

	const listDifference = 2;
	const { position: mainListPos, childLists } = getMainListItem({ editor });

	const { parentNode: listItemParent } = getNodeByPos(anchor, doc, (_, parentNode) =>
		listTypes.includes(parentNode.type.name),
	);

	const { nodesWithoutChildren } = getChildNodesAndParent(listItemParent);

	const parentPos = getParentPosFromChildList(childLists, listItemParent, mainListPos);

	const { prevNode, curNode, nextNode, prevNodePos, curNodePos, nextNodePos } = getNodesAndPos({
		anchor,
		childNodes: nodesWithoutChildren,
		parentListPos: parentPos,
	});

	if ((isUp && !prevNode) || (!isUp && !nextNode)) {
		return detachListItemAndJump(tr, doc, listItemParent, mainListPos, curNode, isUp, anchor, keepNodeSelection);
	}

	const swapPos = parentPos + (isUp ? prevNodePos : nextNodePos);
	const siblingNode = isUp ? prevNode : nextNode;
	const focusPos = isUp ? anchor - prevNode.nodeSize : anchor + nextNode.nodeSize;

	swapNodes(tr, parentPos + curNodePos, swapPos, curNode.nodeSize, siblingNode.nodeSize, listDifference);

	return setMovedSelection(tr, focusPos, keepNodeSelection);
};

const swapNode = ({ isUp, anchor, doc, tr, keepNodeSelection }: MoveProps) => {
	const { node, position } = getNodeByPos(anchor, doc, (_, parentNode): boolean => parentNode === doc);
	if (!node) return tr;

	const titleLocked = hasLeadingTitle(doc);
	if (titleLocked && position === 0) return tr;
	if (isUp && (!position || (titleLocked && position === doc.firstChild.nodeSize))) return tr;

	const { prevNodeSize, nextNodeSize } = getPrevAndNextNodeSize(doc, position);

	if (!nextNodeSize && !isUp) return tr;

	const upPosition = position - prevNodeSize;
	const downPosition = position + node.nodeSize;

	const upFocusPos = anchor - prevNodeSize;
	const downFocusPos = anchor + nextNodeSize;

	const swapPos = isUp ? upPosition : downPosition;
	const swapFocusPos = isUp ? upFocusPos : downFocusPos;

	const firstNode = tr.doc.nodeAt(swapPos);
	const secondNode = tr.doc.nodeAt(position);

	swapNodes(tr, swapPos, position, firstNode.nodeSize, secondNode.nodeSize);
	setMovedSelection(tr, swapFocusPos, keepNodeSelection || (anchor === position && !node.isTextblock));

	return tr;
};

const swap = ({ editor, isUp }: { isUp: boolean; editor: Editor }) => {
	const selection = editor.state.selection;
	const anchor = selection.anchor;
	const doc = editor.state.doc;
	const cursor = selection.$from;

	const markerDifference = 3;

	const { position } = getNodeByPos(anchor, doc, (_, parentNode): boolean => parentNode === doc);
	const keepListNodeSelection = isNodeSelectionInListItem(selection);
	const keepNodeSelection = keepListNodeSelection || selection instanceof NodeSelection;
	const props = { editor, isUp, anchor, doc, tr: editor.state.tr, keepNodeSelection };

	// Both checks expect a cursor in the item's paragraph; a selected node sits one level higher, right after the marker.
	const isList = keepListNodeSelection || (cursor.depth >= 3 ? itemTypes.includes(cursor.node(-1).type.name) : false);
	const firstListNode = keepListNodeSelection || position + markerDifference < anchor;

	const tr = isList && firstListNode ? swapListItem(props) : swapNode(props);
	if (tr.docChanged) editor.view.dispatch(tr);

	return true;
};

const getMoveNode = (key: "Mod-ArrowDown" | "Mod-ArrowUp"): KeyboardShortcut => {
	const isUp = key === "Mod-ArrowUp";

	return {
		key,
		focusShouldBeInsideNode: false,
		rules: [({ editor }: KeyboardRulesProps) => swap({ editor, isUp })],
	};
};

export default getMoveNode;
