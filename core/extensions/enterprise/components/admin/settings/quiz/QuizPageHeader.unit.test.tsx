import { AdminHeaderProvider } from "@ext/enterprise/components/admin/contexts/AdminHeaderContext";
import type { AlertMessageState } from "@ext/enterprise/components/admin/hooks/useAlertMessage";
import { AdminHeaderActions } from "@ext/enterprise/components/admin/modal/AdminHeaderOutlet";
import UiLanguage from "@ext/localization/core/model/Language";
import { cachedSettingsStore } from "@ext/settings/logic/cachedSettingsStore";
import { fireEvent, render, screen } from "@testing-library/react";
import { TooltipProvider } from "@ui-kit/Tooltip";
import { QuizPageHeader } from "./QuizPageHeader";

let mockWriteLock = { locked: false, hint: undefined as string | undefined };

jest.mock("@ext/enterprise/components/admin/contexts/ConfigStorageStatusContext", () => ({
	useSettingsWriteLock: () => mockWriteLock,
}));

const noopAlert: AlertMessageState = {
	isShown: false,
	message: "",
};

const renderHeader = (
	language: UiLanguage,
	props: Partial<{ enabled: boolean; isHealthy: boolean; isSaving: boolean; isContentUnavailable: boolean }> = {},
) => {
	cachedSettingsStore.getState().set("general.language", language);
	const onToggle = jest.fn();
	render(
		<TooltipProvider>
			<AdminHeaderProvider>
				<AdminHeaderActions />
				<QuizPageHeader
					alert={noopAlert}
					enabled={props.enabled ?? false}
					isContentUnavailable={props.isContentUnavailable ?? false}
					isHealthy={props.isHealthy ?? true}
					isRefreshing={false}
					isSaving={props.isSaving ?? false}
					onToggle={onToggle}
				/>
			</AdminHeaderProvider>
		</TooltipProvider>,
	);
	return { onToggle };
};

describe("QuizPageHeader module switch", () => {
	beforeEach(() => {
		mockWriteLock = { locked: false, hint: undefined };
	});

	test.each([
		{ language: UiLanguage.ru, enabled: false, expected: "Выключен" },
		{ language: UiLanguage.ru, enabled: true, expected: "Включен" },
		{ language: UiLanguage.en, enabled: false, expected: "Disabled" },
		{ language: UiLanguage.en, enabled: true, expected: "Enabled" },
	])("shows $expected in $language when enabled=$enabled", ({ language, enabled, expected }) => {
		renderHeader(language, { enabled });

		const toggle = screen.getByRole("switch", { name: expected });
		expect(toggle.getAttribute("aria-checked")).toBe(String(enabled));
	});

	test("toggles module state on click", () => {
		const { onToggle } = renderHeader(UiLanguage.ru, { enabled: false });

		fireEvent.click(screen.getByRole("switch", { name: "Выключен" }));

		expect(onToggle).toHaveBeenCalledWith(true);
	});

	test("disables the switch while write-locked", () => {
		mockWriteLock = { locked: true, hint: "Read-only" };
		renderHeader(UiLanguage.ru, { enabled: true });

		expect((screen.getByRole("switch", { name: "Включен" }) as HTMLButtonElement).disabled).toBe(true);
	});
});
