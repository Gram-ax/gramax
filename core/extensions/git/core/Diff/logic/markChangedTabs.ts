import type { ProseMirrorDiffLine } from "@ext/git/core/Diff/logic/model/ProseMirrorDiffLine";
import type { EditorView } from "prosemirror-view";

const DIFF_TAB_ATTR = "data-diff-tab";
const TABS = '[data-component="tabs"]';

type TabDiffState = "changed" | "added";

const changePos = (line: ProseMirrorDiffLine): number | null => {
	if (line.type === "deleted") return line.insertAfter;
	if (line.type === "added" || line.type === "modified") return line.pos.from;
	return null;
};

const tabHeaderAt = (view: EditorView, tabsPos: number, index: number): HTMLElement | null => {
	const host = view.nodeDOM(tabsPos);
	if (!(host instanceof HTMLElement)) return null;
	const root = host.matches(TABS) ? host : host.querySelector<HTMLElement>(TABS);
	if (!root) return null;
	return (
		[...root.querySelectorAll<HTMLElement>(`.case[data-tab-index="${index}"]`)].find(
			(element) => element.closest(TABS) === root,
		) ?? null
	);
};

const findChangedCases = (view: EditorView, lines: ProseMirrorDiffLine[]): Map<HTMLElement, TabDiffState> => {
	const cases = new Map<HTMLElement, TabDiffState>();
	const size = view.state.doc.content.size;
	for (const line of lines) {
		const pos = changePos(line);
		if (pos === null) continue;
		const Pos = view.state.doc.resolve(Math.min(pos, size));
		if (Pos.depth > 0 && Pos.parent.type.name === "tabs" && Pos.nodeAfter?.type.name === "tab") {
			const header = tabHeaderAt(view, Pos.before(Pos.depth), Pos.index(Pos.depth));
			if (header) cases.set(header, line.type === "added" ? "added" : "changed");
		}
		for (let depth = Pos.depth; depth > 0; depth--) {
			if (Pos.node(depth).type.name !== "tab" || Pos.node(depth - 1).type.name !== "tabs") continue;
			const header = tabHeaderAt(view, Pos.before(depth - 1), Pos.index(depth - 1));
			if (header && !cases.has(header)) cases.set(header, "changed");
		}
	}
	return cases;
};

const markChangedTabs = (view: EditorView, lines: ProseMirrorDiffLine[]) => {
	const changed = findChangedCases(view, lines);
	const marked = [...view.dom.querySelectorAll<HTMLElement>(`[${DIFF_TAB_ATTR}]`)];
	marked.forEach((element) => {
		if (!changed.has(element)) element.removeAttribute(DIFF_TAB_ATTR);
	});
	changed.forEach((state, element) => {
		if (element.getAttribute(DIFF_TAB_ATTR) !== state) element.setAttribute(DIFF_TAB_ATTR, state);
	});
};

export default markChangedTabs;
