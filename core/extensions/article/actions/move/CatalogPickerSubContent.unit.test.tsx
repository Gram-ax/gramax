import CatalogPickerSubContent, {
	type CatalogPickerItem,
	type CatalogPickerSubContentProps,
} from "@ext/article/actions/move/CatalogPickerSubContent";
import { fireEvent, render, screen } from "@testing-library/react";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuSub,
	DropdownMenuSubTrigger,
	DropdownMenuTrigger,
} from "@ui-kit/Dropdown";
import { TooltipProvider } from "@ui-kit/Tooltip";

const LABELS = {
	searchPlaceholder: "Введите запрос",
	createNew: "Создать новый каталог",
	empty: "Нет других каталогов",
	noResults: "Ничего не найдено",
	loading: "Загрузка…",
	error: "Ошибка",
};

const CATALOGS: CatalogPickerItem[] = [
	{ name: "deposits", title: "Вклады" },
	{ name: "cards", title: "Корпоративные карты" },
	{ name: "courses", title: "Курсы (для обучения)" },
];

const renderPicker = (overrides: Partial<CatalogPickerSubContentProps> = {}) => {
	const props: CatalogPickerSubContentProps = {
		catalogs: CATALOGS,
		status: "ready",
		open: true,
		labels: LABELS,
		onSelectCatalog: jest.fn(),
		onCreateNew: jest.fn(),
		...overrides,
	};

	const result = render(
		<TooltipProvider>
			<DropdownMenu open>
				<DropdownMenuTrigger>Действия</DropdownMenuTrigger>
				<DropdownMenuContent>
					<DropdownMenuSub open>
						<DropdownMenuSubTrigger>Переместить</DropdownMenuSubTrigger>
						<CatalogPickerSubContent {...props} />
					</DropdownMenuSub>
				</DropdownMenuContent>
			</DropdownMenu>
		</TooltipProvider>,
	);

	return { ...result, props };
};

describe("CatalogPickerSubContent", () => {
	test("keeps search input above and create button below the scrollable catalog list", () => {
		renderPicker();

		const searchInput = screen.getByPlaceholderText(LABELS.searchPlaceholder);
		const scrollList = screen.getByTestId("catalog-picker-list");
		const createItem = screen.getByRole("menuitem", { name: LABELS.createNew });
		const catalogItem = screen.getByRole("menuitem", { name: "Вклады" });

		expect(scrollList.contains(catalogItem)).toBe(true);
		expect(scrollList.contains(searchInput)).toBe(false);
		expect(scrollList.contains(createItem)).toBe(false);
		expect(searchInput.compareDocumentPosition(scrollList) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
		expect(scrollList.compareDocumentPosition(createItem) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
	});

	test("filters catalogs case-insensitively and shows no-results state when nothing matches", () => {
		renderPicker();

		const searchInput = screen.getByPlaceholderText(LABELS.searchPlaceholder);
		fireEvent.change(searchInput, { target: { value: "КАРТ" } });

		expect(screen.getByRole("menuitem", { name: "Корпоративные карты" })).toBeTruthy();
		expect(screen.queryByRole("menuitem", { name: "Вклады" })).toBeNull();
		expect(screen.getByRole("menuitem", { name: LABELS.createNew })).toBeTruthy();

		fireEvent.change(searchInput, { target: { value: "нет-такого" } });
		expect(screen.getByText(LABELS.noResults)).toBeTruthy();
		expect(screen.getByRole("menuitem", { name: LABELS.createNew })).toBeTruthy();
	});

	test("shows empty, loading, and error states inside the list while keeping create button available", () => {
		const { rerender } = render(
			<TooltipProvider>
				<DropdownMenu open>
					<DropdownMenuTrigger>Действия</DropdownMenuTrigger>
					<DropdownMenuContent>
						<DropdownMenuSub open>
							<DropdownMenuSubTrigger>Переместить</DropdownMenuSubTrigger>
							<CatalogPickerSubContent
								catalogs={[]}
								labels={LABELS}
								onCreateNew={jest.fn()}
								onSelectCatalog={jest.fn()}
								open
								status="ready"
							/>
						</DropdownMenuSub>
					</DropdownMenuContent>
				</DropdownMenu>
			</TooltipProvider>,
		);

		expect(screen.getByText(LABELS.empty)).toBeTruthy();
		expect(screen.getByRole("menuitem", { name: LABELS.createNew })).toBeTruthy();

		rerender(
			<TooltipProvider>
				<DropdownMenu open>
					<DropdownMenuTrigger>Действия</DropdownMenuTrigger>
					<DropdownMenuContent>
						<DropdownMenuSub open>
							<DropdownMenuSubTrigger>Переместить</DropdownMenuSubTrigger>
							<CatalogPickerSubContent
								catalogs={[]}
								labels={LABELS}
								onCreateNew={jest.fn()}
								onSelectCatalog={jest.fn()}
								open
								status="loading"
							/>
						</DropdownMenuSub>
					</DropdownMenuContent>
				</DropdownMenu>
			</TooltipProvider>,
		);
		expect(screen.getByText(LABELS.loading)).toBeTruthy();

		rerender(
			<TooltipProvider>
				<DropdownMenu open>
					<DropdownMenuTrigger>Действия</DropdownMenuTrigger>
					<DropdownMenuContent>
						<DropdownMenuSub open>
							<DropdownMenuSubTrigger>Переместить</DropdownMenuSubTrigger>
							<CatalogPickerSubContent
								catalogs={[]}
								labels={LABELS}
								onCreateNew={jest.fn()}
								onSelectCatalog={jest.fn()}
								open
								status="error"
							/>
						</DropdownMenuSub>
					</DropdownMenuContent>
				</DropdownMenu>
			</TooltipProvider>,
		);
		expect(screen.getByText(LABELS.error)).toBeTruthy();
	});

	test("resets search when submenu closes", () => {
		const { rerender } = render(
			<TooltipProvider>
				<DropdownMenu open>
					<DropdownMenuTrigger>Действия</DropdownMenuTrigger>
					<DropdownMenuContent>
						<DropdownMenuSub open>
							<DropdownMenuSubTrigger>Переместить</DropdownMenuSubTrigger>
							<CatalogPickerSubContent
								catalogs={CATALOGS}
								labels={LABELS}
								onCreateNew={jest.fn()}
								onSelectCatalog={jest.fn()}
								open
								status="ready"
							/>
						</DropdownMenuSub>
					</DropdownMenuContent>
				</DropdownMenu>
			</TooltipProvider>,
		);

		const searchInput = screen.getByPlaceholderText(LABELS.searchPlaceholder) as HTMLInputElement;
		fireEvent.change(searchInput, { target: { value: "вкл" } });
		expect(searchInput.value).toBe("вкл");

		rerender(
			<TooltipProvider>
				<DropdownMenu open>
					<DropdownMenuTrigger>Действия</DropdownMenuTrigger>
					<DropdownMenuContent>
						<DropdownMenuSub open>
							<DropdownMenuSubTrigger>Переместить</DropdownMenuSubTrigger>
							<CatalogPickerSubContent
								catalogs={CATALOGS}
								labels={LABELS}
								onCreateNew={jest.fn()}
								onSelectCatalog={jest.fn()}
								open={false}
								status="ready"
							/>
						</DropdownMenuSub>
					</DropdownMenuContent>
				</DropdownMenu>
			</TooltipProvider>,
		);

		expect((screen.getByPlaceholderText(LABELS.searchPlaceholder) as HTMLInputElement).value).toBe("");
	});

	test("invokes onSelectCatalog and onCreateNew on item selection", () => {
		const { props } = renderPicker();

		fireEvent.click(screen.getByRole("menuitem", { name: "Вклады" }));
		expect(props.onSelectCatalog).toHaveBeenCalledWith(
			expect.objectContaining({ name: "deposits", title: "Вклады" }),
		);

		fireEvent.click(screen.getByRole("menuitem", { name: LABELS.createNew }));
		expect(props.onCreateNew).toHaveBeenCalledTimes(1);
	});
});
