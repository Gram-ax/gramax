/** biome-ignore-all lint/style/useNamingConvention: Jest ESM mock markers */

let mockPaginationDone: () => Promise<void>;

jest.mock("@core-ui/ContextServices/views/articleView/ArticleViewService", () => ({
	__esModule: true,
	default: { setDefaultBottomView: jest.fn() },
}));
jest.mock("@core-ui/ContextServices/PageDataContext", () => ({
	__esModule: true,
	default: { value: { language: {} } },
}));
jest.mock("@ext/print/components/hooks/usePaginationTask", () => ({
	usePaginationTask: ({ onDone }: { onDone: () => Promise<void> }) => {
		mockPaginationDone = onDone;
		return { start: jest.fn(), cancel: jest.fn() };
	},
}));
jest.mock("@ext/print/components/PrintPages", () => ({
	__esModule: true,
	default: () => <div className="print-body">Printed page</div>,
}));
jest.mock("@ext/print/utils/runPrint", () => ({ runPrint: jest.fn() }));

import type { ClientCatalogProps } from "@core/SitePresenter/SitePresenter";
import type ApiUrlCreator from "@core-ui/ApiServices/ApiUrlCreator";
import ArticleViewService from "@core-ui/ContextServices/views/articleView/ArticleViewService";
import UiLanguage from "@ext/localization/core/model/Language";
import PrintView from "@ext/print/components/PrintView";
import { NO_PRINT_KEY } from "@ext/print/const";
import { runPrint } from "@ext/print/utils/runPrint";
import { cachedSettingsStore, getCachedSetting } from "@ext/settings/logic/cachedSettingsStore";
import { act, fireEvent, render, screen, within } from "@testing-library/react";

const tearDownPrintView = ArticleViewService.setDefaultBottomView as jest.Mock;

const renderPrintView = (onComplete?: () => void) =>
	render(
		<PrintView
			apiUrlCreator={{} as ApiUrlCreator}
			catalogProps={{ language: "en" } as ClientCatalogProps}
			onComplete={onComplete}
			params={{ titlePage: false, tocPage: false, titleNumber: false }}
		/>,
	);

const finishPagination = () => act(() => mockPaginationDone());

describe("The PDF export's print view", () => {
	const originalLanguage = getCachedSetting("general.language");
	const setLanguage = (language: UiLanguage) => cachedSettingsStore.getState().set("general.language", language);

	afterEach(() => {
		window.localStorage.removeItem(NO_PRINT_KEY);
		setLanguage(originalLanguage);
		jest.clearAllMocks();
	});

	test.each([
		[UiLanguage.en, "Print preview", "Close"],
		[UiLanguage.ru, "Предпросмотр печати", "Закрыть"],
	])(
		"kept on screen by NO_PRINT is a named region with a close button (%s)",
		async (language, previewName, closeName) => {
			setLanguage(language);
			window.localStorage.setItem(NO_PRINT_KEY, "1");
			renderPrintView();

			await finishPagination();

			const preview = screen.getByRole("region", { name: previewName });
			expect(within(preview).getByText("Printed page")).toBeTruthy();
			expect(runPrint).not.toHaveBeenCalled();

			fireEvent.click(within(preview).getByRole("button", { name: closeName }));
			expect(tearDownPrintView).toHaveBeenCalledTimes(1);
		},
	);

	test("calls onComplete when closing the NO_PRINT preview by button or Escape", async () => {
		window.localStorage.setItem(NO_PRINT_KEY, "1");
		const onComplete = jest.fn();
		const { unmount } = renderPrintView(onComplete);

		await finishPagination();

		const preview = screen.getByRole("region", { name: "Print preview" });
		fireEvent.click(within(preview).getByRole("button", { name: "Close" }));
		expect(onComplete).toHaveBeenCalledTimes(1);
		expect(tearDownPrintView).not.toHaveBeenCalled();

		unmount();
		onComplete.mockClear();

		renderPrintView(onComplete);
		await finishPagination();

		fireEvent.keyDown(window, { key: "Escape" });
		expect(onComplete).toHaveBeenCalledTimes(1);
		expect(tearDownPrintView).not.toHaveBeenCalled();
	});

	test("is not a region while it is being measured or printed", async () => {
		renderPrintView();
		expect(screen.queryByRole("region", { hidden: true })).toBeNull();

		await finishPagination();

		expect(runPrint).toHaveBeenCalledTimes(1);
		expect(screen.queryByRole("region", { hidden: true })).toBeNull();
		expect(screen.queryByRole("button", { hidden: true })).toBeNull();
	});
});
