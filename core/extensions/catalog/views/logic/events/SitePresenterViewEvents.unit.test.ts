import { createEventEmitter } from "@core/Event/EventEmitter";
import type SitePresenter from "@core/SitePresenter/SitePresenter";
import type SitePresenterEvents from "@core/SitePresenter/SitePresenterEvents";
import SitePresenterViewEvents from "@ext/catalog/views/logic/events/SitePresenterViewEvents";
import type { CatalogView } from "@ext/catalog/views/models/CatalogViews";

const view: CatalogView = { id: "v", name: "v", filters: [{ id: "os", value: ["linux"] }], properties: [] };

const tabsTree = () => ({
	name: "tabs",
	attributes: {},
	children: [
		{ name: "tab", attributes: { name: "Windows", idx: 0, property: [] }, children: [] },
		{
			name: "tab",
			attributes: { name: "Linux", idx: 1, property: [{ id: "os", value: ["linux"] }] },
			children: [],
		},
	],
});

const mount = () => {
	const events = createEventEmitter<SitePresenterEvents>();
	new SitePresenterViewEvents({ events } as unknown as SitePresenter).mount();
	return events;
};

const context = { getCatalog: () => ({ props: { resolvedView: view } }) };

describe("SitePresenterViewEvents", () => {
	it("filters tabs for the reader", async () => {
		const events = mount();
		const mutable = { content: tabsTree() as unknown };

		await events.emit("before-return-content", { mutable, context, mode: "read" } as never);

		expect(mutable.content).not.toEqual(tabsTree());
	});

	it("leaves the edit tree alone, so saving cannot drop a hidden tab", async () => {
		const events = mount();
		const original = tabsTree();
		const mutable = { content: original as unknown };

		await events.emit("before-return-content", { mutable, context, mode: "edit" } as never);

		expect(mutable.content).toBe(original);
	});

	it("leaves the markdown tree alone", async () => {
		const events = mount();
		const original = tabsTree();
		const mutable = { content: original as unknown };

		await events.emit("before-return-content", { mutable, context, mode: "markdown" } as never);

		expect(mutable.content).toBe(original);
	});
});
