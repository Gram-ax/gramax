import UiLanguage from "@ext/localization/core/model/Language";
import { cachedSettingsStore } from "@ext/settings/logic/cachedSettingsStore";
import { act, render, screen } from "@testing-library/react";
import UpdateChecker from "./UpdateChecker";

// Tauri IPC and BroadcastChannel are not available in jsdom: the updater state and commands are replaced at that boundary.
jest.mock("../window/commands", () => ({ updateCheck: jest.fn() }));
jest.mock("./updateEvents", () => ({
	...jest.requireActual("./updateEvents"),
	createUpdateEventsChannel: () => ({ postMessage: jest.fn(), addEventListener: jest.fn(), close: jest.fn() }),
}));
jest.mock("./useUpdateChecker", () => {
	const actual = jest.requireActual("./useUpdateChecker");
	const { UpdateAcceptance } = jest.requireActual("./updateEvents");
	return {
		...actual,
		// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
		__esModule: true,
		default: () => ({
			state: { state: actual.UpdateStatus.Ready, info: {} },
			acceptance: UpdateAcceptance.None,
			resetUpdate: jest.fn(),
			install: jest.fn(),
			accept: jest.fn(),
			decline: jest.fn(),
			installed: false,
			dismissInstalled: jest.fn(),
		}),
	};
});

const setLanguage = (language: UiLanguage) => {
	act(() => {
		cachedSettingsStore.getState().set("general.language", language);
	});
};

describe("UpdateChecker", () => {
	afterEach(() => setLanguage(UiLanguage.en));

	it("shows the update toast in the language the user switched to", () => {
		setLanguage(UiLanguage.en);
		render(<UpdateChecker />);
		expect(screen.getByText("New version is available")).toBeTruthy();

		setLanguage(UiLanguage.ru);
		expect(screen.getByText("Доступна новая версия")).toBeTruthy();
		expect(screen.queryByText("New version is available")).toBeNull();
	});
});
