import {
	catalogReportSettingsStore,
	updateCatalogReportSettings,
} from "@ext/catalog/report/logic/catalogReportSettingsStore";
import { Display } from "@ext/properties/models/display";

const STORAGE_KEY = "catalog-report-settings-state";

const settingsOf = (catalogName: string) => catalogReportSettingsStore.getState().byCatalog[catalogName];

describe("catalogReportSettingsStore", () => {
	beforeEach(() => {
		localStorage.clear();
		catalogReportSettingsStore.setState({ byCatalog: {} });
	});

	it("keeps each catalog on its own settings", () => {
		updateCatalogReportSettings("docs", { display: Display.Kanban, groupby: ["status"] });
		updateCatalogReportSettings("board", { display: Display.Table });

		expect(settingsOf("docs").display).toBe(Display.Kanban);
		expect(settingsOf("docs").groupby).toEqual(["status"]);
		expect(settingsOf("board").display).toBe(Display.Table);
		expect(settingsOf("board").groupby).toEqual([]);
	});

	it("fills an unknown catalog from the defaults before applying the patch", () => {
		updateCatalogReportSettings("docs", { select: ["assignee"] });

		expect(settingsOf("docs")).toEqual({
			defs: [],
			orderby: [],
			groupby: [],
			select: ["assignee"],
			display: Display.List,
		});
	});

	it("survives a reload", async () => {
		updateCatalogReportSettings("docs", { display: Display.Kanban, groupby: ["status"] });

		// Resetting the state persists it too, so a reload means putting back what the device had.
		const onDevice = localStorage.getItem(STORAGE_KEY);
		catalogReportSettingsStore.setState({ byCatalog: {} });
		localStorage.setItem(STORAGE_KEY, onDevice);
		await catalogReportSettingsStore.persist.rehydrate();

		expect(settingsOf("docs").display).toBe(Display.Kanban);
		expect(settingsOf("docs").groupby).toEqual(["status"]);
	});

	it("writes the settings of every catalog under one device-local key", () => {
		updateCatalogReportSettings("docs", { display: Display.Kanban });
		updateCatalogReportSettings("board", { display: Display.Table });

		const stored = JSON.parse(localStorage.getItem(STORAGE_KEY));

		expect(Object.keys(stored.state.byCatalog)).toEqual(["docs", "board"]);
		expect(stored.state.byCatalog.docs.display).toBe(Display.Kanban);
		expect(stored.state.byCatalog.board.display).toBe(Display.Table);
	});
});
