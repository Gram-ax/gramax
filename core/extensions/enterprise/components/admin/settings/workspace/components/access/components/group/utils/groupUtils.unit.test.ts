import UiLanguage from "@ext/localization/core/model/Language";
import { cachedSettingsStore, getCachedSetting } from "@ext/settings/logic/cachedSettingsStore";
import { getGroupDisplayNameById, getGroupsWithNames } from "./groupUtils";

describe("system group names", () => {
	const originalLanguage = getCachedSetting("general.language");

	beforeEach(() => cachedSettingsStore.getState().set("general.language", UiLanguage.ru));
	afterEach(() => cachedSettingsStore.getState().set("general.language", originalLanguage));

	it("shows Everyone and Authenticated in the admin's language, keeping their ids", () => {
		expect(getGroupsWithNames({}).map(({ id, name }) => ({ id, name }))).toEqual([
			{ id: "Everyone", name: "Все" },
			{ id: "Authenticated", name: "Авторизованные" },
		]);
		expect(getGroupDisplayNameById("Authenticated", {})).toBe("Авторизованные");
	});

	it("keeps the name an admin gave a custom group", () => {
		expect(getGroupDisplayNameById("cards", { cards: { name: "Cards", members: [] } } as never)).toBe("Cards");
	});
});
