import { type EditorState, Selection } from "@tiptap/pm/state";

const getSelectionInActiveTab = (state: EditorState, tabsPos: number, activeIdx: number): Selection | null => {
	const tabs = state.doc.nodeAt(tabsPos);
	if (!tabs) return null;

	const { from } = state.selection;
	const contentStart = tabsPos + 1;
	let activeTabPos: number | null = null;
	let selectedTabIdx: number | null = null;

	tabs.forEach((tab, offset, index) => {
		const tabPos = contentStart + offset;
		if (index === activeIdx) activeTabPos = tabPos;
		if (from > tabPos && from < tabPos + tab.nodeSize) selectedTabIdx = index;
	});

	if (selectedTabIdx === null || selectedTabIdx === activeIdx || activeTabPos === null) return null;
	return Selection.near(state.doc.resolve(activeTabPos + 1));
};

export default getSelectionInActiveTab;
