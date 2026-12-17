import { act, fireEvent, render, screen } from "@testing-library/react";
import { TooltipProvider } from "@ui-kit/Tooltip";
import { MainContent } from "./MainContent";

const mockMounted = jest.fn();
const mockUnmounted = jest.fn();
const mockDialogOpenChange = jest.fn();
const mockScrollContainer: { current: HTMLDivElement | null } = { current: null };
let mockExportSignal: AbortSignal | null = null;

jest.mock("@ext/localization/locale/translate", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: (key: string) => key,
	getCurrentLanguage: () => "ru",
}));

jest.mock("@ext/enterprise/components/admin/hooks/useAdminPage", () => ({
	useAdminPage: () => ({
		settings: {},
		globalError: null,
		retry: jest.fn(),
		scrollContainerRef: jest.requireActual("react").useRef(null),
		page: "searchMetrics",
		pageParams: undefined,
		tryNavigate: jest.fn(),
	}),
}));

jest.mock("@ext/enterprise/model/AdminPageModel", () => ({
	adminPageDescriptors: {
		searchMetrics: { expandable: true, icon: "search" },
		about: { type: "single", page: "about", icon: "info" },
	},
	sidebarSections: [],
}));

jest.mock("@ext/enterprise/utils/getAdminPageTitle", () => ({
	getAdminPageTitle: () => "Search report",
	getAdminPageDescription: () => "Search report details",
}));

jest.mock("@ext/enterprise/components/admin/modal/ConfigStorageBanner", () => ({ ConfigStorageBanner: () => null }));

jest.unmock("ics-ui-kit/components/dialog");

jest.mock("@ext/enterprise/components/admin/modal/PageRenderer", () => ({
	PageRenderer: () => {
		const { useEffect, useState } = jest.requireActual("react");
		const { useAdminHeader } = jest.requireActual("@ext/enterprise/components/admin/hooks/useAdminHeader");
		const ExportMenu = jest.requireActual(
			"@ext/enterprise/components/admin/settings/metrics/export/MetricsExportActionsMenu",
		).default;
		const { useScrollContainer } = jest.requireActual(
			"@ext/enterprise/components/admin/contexts/ScrollContainerContext",
		);
		const [query, setQuery] = useState("A");
		const [articleSelected, setArticleSelected] = useState(false);
		const [period, setPeriod] = useState("month");
		mockScrollContainer.current = useScrollContainer();
		useEffect(() => {
			mockMounted();
			return mockUnmounted;
		}, []);
		useAdminHeader({
			title: "Search report",
			actions: (
				<>
					<input aria-label="Period" onChange={(event) => setPeriod(event.target.value)} value={period} />
					<ExportMenu
						disabled={false}
						fileName="report"
						onExport={(_format: string, _locale: string, signal: AbortSignal) =>
							new Promise<Blob>((_resolve, reject) => {
								mockExportSignal = signal;
								signal.addEventListener(
									"abort",
									() => reject(new DOMException("Aborted", "AbortError")),
									{ once: true },
								);
							})
						}
					/>
				</>
			),
		});
		return (
			<>
				<select aria-label="Query" onChange={(event) => setQuery(event.target.value)} value={query}>
					<option>A</option>
					<option>B</option>
				</select>
				<label>
					<input
						checked={articleSelected}
						onChange={(event) => setArticleSelected(event.target.checked)}
						type="checkbox"
					/>
					Article 42
				</label>
				<output aria-label="Report data">{`${query}: ${articleSelected ? "article 42" : "all articles"}`}</output>
			</>
		);
	},
}));

const renderReport = (open = true) => (
	<TooltipProvider>
		<MainContent onClose={jest.fn()} onDialogOpenChange={mockDialogOpenChange} open={open} />
	</TooltipProvider>
);

beforeEach(() => {
	jest.clearAllMocks();
	mockScrollContainer.current = null;
	mockExportSignal = null;
});

test.each(["restore button", "Escape"])("preserves report selection, filters and scroll after %s", (restore) => {
	render(renderReport());
	fireEvent.change(screen.getByRole("combobox", { name: "Query" }), { target: { value: "B" } });
	fireEvent.pointerDown(screen.getByRole("checkbox", { name: "Article 42" }));
	fireEvent.click(screen.getByRole("checkbox", { name: "Article 42" }));
	fireEvent.change(screen.getByRole("textbox", { name: "Period" }), { target: { value: "week" } });
	const data = screen.getByLabelText("Report data");
	const scrollContainer = mockScrollContainer.current;
	if (scrollContainer) {
		scrollContainer.scrollTop = 83;
		fireEvent.scroll(scrollContainer);
	}

	fireEvent.click(screen.getByRole("button", { name: "floating-panel.maximize" }));
	expect(screen.getByRole("dialog", { name: "Search report" }).contains(data)).toBe(true);
	expect(data.textContent).toBe("B: article 42");
	expect((screen.getByRole("textbox", { name: "Period" }) as HTMLInputElement).value).toBe("week");
	expect(scrollContainer).not.toBeNull();
	expect(mockScrollContainer.current).toBe(scrollContainer);
	expect(scrollContainer.scrollTop).toBe(83);

	if (restore === "Escape") fireEvent.keyDown(document, { key: "Escape" });
	else fireEvent.click(screen.getByRole("button", { name: "floating-panel.restore" }));

	expect(screen.getByRole("dialog", { name: "enterprise.admin.settings-title" }).contains(data)).toBe(true);
	expect(data.textContent).toBe("B: article 42");
	expect((screen.getByRole("textbox", { name: "Period" }) as HTMLInputElement).value).toBe("week");
	expect(mockMounted).toHaveBeenCalledTimes(1);
	expect(mockUnmounted).not.toHaveBeenCalled();
	expect(mockDialogOpenChange).not.toHaveBeenCalled();
});

test("releases the report when settings close while it is expanded", () => {
	const view = render(renderReport());
	fireEvent.click(screen.getByRole("button", { name: "floating-panel.maximize" }));
	view.rerender(renderReport(false));
	expect(screen.queryByRole("dialog")).toBeNull();
	expect(screen.queryByLabelText("Report data")).toBeNull();
	expect(mockUnmounted).toHaveBeenCalledTimes(1);
});

test.each(["CSV", "XLSX"])("keeps a pending %s export alive while changing report size", async (format) => {
	const view = render(renderReport());
	fireEvent.keyDown(screen.getByRole("button", { name: "actions" }), { key: "Enter" });
	fireEvent.click(await screen.findByRole("menuitem", { name: new RegExp(format) }));
	expect(mockExportSignal).not.toBeNull();
	expect(mockExportSignal.aborted).toBe(false);

	fireEvent.click(screen.getByRole("button", { name: "floating-panel.maximize" }));
	expect(mockExportSignal.aborted).toBe(false);
	fireEvent.click(screen.getByRole("button", { name: "floating-panel.restore" }));
	expect(mockExportSignal.aborted).toBe(false);
	fireEvent.click(screen.getByRole("button", { name: "floating-panel.maximize" }));
	fireEvent.keyDown(document, { key: "Escape" });
	expect(mockExportSignal.aborted).toBe(false);

	await act(async () => view.rerender(renderReport(false)));
	expect(mockExportSignal.aborted).toBe(true);
});
