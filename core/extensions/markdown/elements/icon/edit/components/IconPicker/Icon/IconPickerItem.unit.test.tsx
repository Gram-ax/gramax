import type { IconCode } from "@components/Atoms/Icon/LucideIcon";
import { tooltipDelay } from "@core-ui/timings";
import UiLanguage from "@ext/localization/core/model/Language";
import * as translate from "@ext/localization/locale/translate";
import { IconPickerItem } from "@ext/markdown/elements/icon/edit/components/IconPicker/Icon/IconPickerItem";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { TooltipProvider } from "@ui-kit/Tooltip";

describe("IconPickerItem", () => {
	const hadPointerEvent = "PointerEvent" in window;

	beforeAll(() => {
		if (!hadPointerEvent) window.PointerEvent = class extends MouseEvent {} as typeof PointerEvent;
		jest.useFakeTimers();
	});

	afterEach(() => jest.restoreAllMocks());

	afterAll(() => {
		if (!hadPointerEvent) delete (window as { PointerEvent?: typeof PointerEvent }).PointerEvent;
		jest.useRealTimers();
	});

	test.each([
		[UiLanguage.ru, "search", "поиск"],
		[UiLanguage.en, "search", "search"],
		[UiLanguage.ru, "arrow-up-1-0", "сортировка чисел от 1 до 0"],
	])("shows the localized %s title with an uppercase first letter on hover", (language, code, label) => {
		jest.spyOn(translate, "getCurrentLanguage").mockReturnValue(language);
		render(
			<TooltipProvider>
				<IconPickerItem code={code as IconCode} data-testid="icon-picker-item" />
			</TooltipProvider>,
		);

		fireEvent.pointerMove(screen.getByTestId("icon-picker-item"));
		act(() => jest.advanceTimersByTime(tooltipDelay.standard));

		expect(screen.getByRole("tooltip").textContent).toBe(label);
		expect(screen.getAllByText(label).some((element) => element.classList.contains("first-letter:uppercase"))).toBe(
			true,
		);
	});
});
