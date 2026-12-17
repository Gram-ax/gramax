import { AdminHeaderProvider } from "@ext/enterprise/components/admin/contexts/AdminHeaderContext";
import { AdminHeaderActions } from "@ext/enterprise/components/admin/modal/AdminHeaderOutlet";
import UiLanguage from "@ext/localization/core/model/Language";
import { cachedSettingsStore } from "@ext/settings/logic/cachedSettingsStore";
import { fireEvent, render, screen } from "@testing-library/react";
import { TooltipProvider } from "@ui-kit/Tooltip";
import FeedbackComponent, { type FeedbackSettings } from "./FeedbackComponent";

let mockFeedback: FeedbackSettings;
const mockUpdate = jest.fn();

jest.mock("@ext/enterprise/components/admin/contexts/SettingsContext", () => ({
	useSettings: () => ({
		settings: { feedback: mockFeedback },
		gesUrl: "https://ges.test",
		update: mockUpdate,
		ensureLoaded: jest.fn(),
		isInitialLoading: () => false,
		isRefreshing: () => false,
		getTabError: () => null,
		healthcheckDataProvider: {},
	}),
}));

jest.mock("@ext/enterprise/components/admin/settings/HealthCheck", () => ({
	useHealthCheck: () => ({ isHealthy: true, healthCheckLoader: null }),
}));

jest.mock("@ext/enterprise/components/admin/contexts/ConfigStorageStatusContext", () => ({
	useSettingsWriteLock: () => ({ locked: false, hint: undefined }),
}));

const renderFeedback = (language: UiLanguage, enabled: boolean) => {
	cachedSettingsStore.getState().set("general.language", language);
	mockFeedback = { enabled, rating: { kind: "scale", explainUpTo: 2 } };
	return render(
		<TooltipProvider>
			<AdminHeaderProvider>
				<AdminHeaderActions />
				<FeedbackComponent />
			</AdminHeaderProvider>
		</TooltipProvider>,
	);
};

describe("FeedbackComponent header switch", () => {
	beforeEach(() => {
		mockUpdate.mockReset();
	});

	test.each([
		{ language: UiLanguage.ru, enabled: false, expected: "Выключен" },
		{ language: UiLanguage.ru, enabled: true, expected: "Включен" },
		{ language: UiLanguage.en, enabled: false, expected: "Disabled" },
		{ language: UiLanguage.en, enabled: true, expected: "Enabled" },
	])("shows $expected in $language when enabled=$enabled", ({ language, enabled, expected }) => {
		renderFeedback(language, enabled);

		const toggle = screen.getByRole("switch", { name: expected });
		expect(toggle.getAttribute("aria-checked")).toBe(String(enabled));
	});

	test("toggles feedback enabled state on click", () => {
		renderFeedback(UiLanguage.ru, false);

		fireEvent.click(screen.getByRole("switch", { name: "Выключен" }));

		expect(mockUpdate).toHaveBeenCalledWith("feedback", {
			enabled: true,
			rating: { kind: "scale", explainUpTo: 2 },
		});
	});
});
