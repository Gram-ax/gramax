import type { CatalogView } from "@ext/catalog/views/models/CatalogViews";
import type TabAttrs from "@ext/markdown/elements/tabs/model/TabAttrs";
import getRenderedTabIndexes, {
	shouldHideSingleCase,
} from "@ext/markdown/elements/tabs/render/logic/getRenderedTabIndexes";

const view: CatalogView = { id: "v", name: "v", filters: [{ id: "os", value: ["linux"] }], properties: [] };

const tabs: TabAttrs[] = [
	{ name: "Windows", idx: 0, property: [] },
	{ name: "Linux", idx: 1, property: [{ id: "os", value: ["linux"] }] },
];

const allHidden: TabAttrs[] = [{ name: "Linux", idx: 0, property: [{ id: "os", value: ["linux"] }] }];

describe("getRenderedTabIndexes", () => {
	it("keeps every tab when no view is applied", () => {
		expect(getRenderedTabIndexes(tabs, undefined, false)).toEqual([0, 1]);
	});

	it("drops the tabs the view hides", () => {
		expect(getRenderedTabIndexes(tabs, view, false)).toEqual([0]);
	});

	it("hides the whole block for the reader when the view hides every tab", () => {
		expect(getRenderedTabIndexes(allHidden, view, false)).toEqual([]);
	});

	it("keeps the block visible in the editor when the view hides every tab, so it stays deletable", () => {
		expect(getRenderedTabIndexes(allHidden, view, true)).toEqual([0]);
	});

	it("still hides individual tabs in the editor while some remain visible", () => {
		expect(getRenderedTabIndexes(tabs, view, true)).toEqual([0]);
	});
});

describe("shouldHideSingleCase", () => {
	it("hides the lone tab's case for the reader, so a narrowed block reads as plain content", () => {
		expect(shouldHideSingleCase(1, view, false)).toBe(true);
	});

	it("keeps it in the editor, where the author still has to see and reach the tab", () => {
		expect(shouldHideSingleCase(1, view, true)).toBe(false);
	});

	it("keeps it when no view narrowed anything", () => {
		expect(shouldHideSingleCase(1, undefined, false)).toBe(false);
	});

	it("keeps it while more than one tab is visible", () => {
		expect(shouldHideSingleCase(2, view, false)).toBe(false);
	});
});
