import type { Meta, StoryObj } from "@storybook/react-vite";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuLabel,
	DropdownMenuSeparator,
	DropdownMenuSub,
	DropdownMenuSubTrigger,
	DropdownMenuTrigger,
} from "@ui-kit/Dropdown";
import { Icon } from "@ui-kit/Icon";
import { ComponentVariantProvider } from "@ui-kit/Providers";
import { useState } from "react";
import { userEvent, within } from "storybook/test";
import CatalogPickerSubContent, {
	type CatalogPickerItem,
	type CatalogPickerSubContentProps,
} from "./CatalogPickerSubContent";

const DEFAULT_LABELS = {
	searchPlaceholder: "Введите запрос",
	createNew: "Создать новый каталог",
	empty: "Нет других каталогов",
	noResults: "Ничего не найдено",
	loading: "Загрузка…",
	error: "Ошибка",
};

const MANY_CATALOGS: CatalogPickerItem[] = [
	{ name: "deposits", title: "Вклады" },
	{ name: "corp-cards", title: "Корпоративные карты" },
	{ name: "courses", title: "Курсы (для обучения)" },
	{ name: "product-algorithms", title: "Алгоритмы по продуктам и услугам" },
	{ name: "gramax-rshb", title: "Gramax для РСХБ" },
	{ name: "deposits-training", title: "Вклады (для обучения)" },
	{ name: "cc-algorithms", title: "Алгоритмы КЦ" },
	{ name: "upep", title: "УПЭП" },
	{ name: "work-standards", title: "Стандарты работы" },
	{ name: "test-vasiliev", title: "Тест Васильев Gramax" },
	{ name: "mortgage", title: "Ипотечное кредитование" },
	{ name: "consumer-loans", title: "Потребительские кредиты" },
	{ name: "insurance", title: "Страховые продукты" },
	{ name: "settlement", title: "Расчетно-кассовое обслуживание" },
	{ name: "payroll", title: "Зарплатные проекты" },
	{ name: "acquiring", title: "Торговый и интернет-эквайринг" },
];

const LONG_TITLE_CATALOGS: CatalogPickerItem[] = [
	{
		name: "long-1",
		title: "Регламент обслуживания корпоративных клиентов в региональных отделениях и филиалах банка",
	},
	{
		name: "long-2",
		title: "Руководство по оформлению комплексного страхования держателей платежных карт премиального сегмента",
	},
	{ name: "short", title: "Вклады" },
];

const openMoveSubmenu = async (canvasElement: HTMLElement) => {
	const page = within(canvasElement.ownerDocument.body);
	await userEvent.click(within(canvasElement).getByRole("button"));
	const moveTrigger = await page.findByRole("menuitem", { name: "Переместить" });
	moveTrigger.focus();
	await userEvent.keyboard("{ArrowRight}");
	return page;
};

const StoryHost = (props: CatalogPickerSubContentProps) => {
	const [isSubOpen, setIsSubOpen] = useState(false);

	return (
		<ComponentVariantProvider variant="glass">
			<div className="flex min-h-screen items-start p-8">
				<DropdownMenu modal={false}>
					<DropdownMenuTrigger asChild>
						<button
							aria-label="Действия со статьей"
							className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-secondary-border bg-secondary-bg text-primary-fg"
							type="button"
						>
							<Icon icon="ellipsis" />
						</button>
					</DropdownMenuTrigger>
					<DropdownMenuContent align="start" side="right">
						<DropdownMenuLabel className="text-primary-fg">Действия со статьей</DropdownMenuLabel>
						<DropdownMenuItem>
							<Icon icon="pencil" />
							Настроить
						</DropdownMenuItem>
						<DropdownMenuSub onOpenChange={setIsSubOpen}>
							<DropdownMenuSubTrigger>
								<Icon icon="arrow-right" />
								Переместить
							</DropdownMenuSubTrigger>
							<CatalogPickerSubContent {...props} open={isSubOpen} />
						</DropdownMenuSub>
						<DropdownMenuItem>
							<Icon icon="star" />
							Добавить в избранное
						</DropdownMenuItem>
						<DropdownMenuSeparator />
						<DropdownMenuItem>
							<Icon icon="trash" />
							Удалить
						</DropdownMenuItem>
					</DropdownMenuContent>
				</DropdownMenu>
			</div>
		</ComponentVariantProvider>
	);
};

const meta = {
	title: "core/extensions/article/actions/move/CatalogPickerSubContent",
	component: CatalogPickerSubContent,
	parameters: { layout: "fullscreen" },
	args: {
		catalogs: MANY_CATALOGS,
		status: "ready",
		labels: DEFAULT_LABELS,
		onSelectCatalog: () => {},
		onCreateNew: () => {},
	},
	render: (args) => <StoryHost {...args} />,
	play: async ({ canvasElement }) => {
		await openMoveSubmenu(canvasElement);
	},
} satisfies Meta<typeof CatalogPickerSubContent>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
	name: "Список каталогов со скроллом",
};

export const Filtered: Story = {
	name: "Поиск по каталогам",
	play: async ({ canvasElement }) => {
		const page = await openMoveSubmenu(canvasElement);
		const searchInput = await page.findByPlaceholderText(DEFAULT_LABELS.searchPlaceholder);
		await userEvent.type(searchInput, "вклад", { delay: null });
	},
};

export const NoResults: Story = {
	name: "Ничего не найдено",
	play: async ({ canvasElement }) => {
		const page = await openMoveSubmenu(canvasElement);
		const searchInput = await page.findByPlaceholderText(DEFAULT_LABELS.searchPlaceholder);
		await userEvent.type(searchInput, "несуществующий", { delay: null });
	},
};

export const Empty: Story = {
	name: "Нет других каталогов",
	args: {
		catalogs: [],
	},
};

export const Loading: Story = {
	name: "Загрузка",
	args: {
		catalogs: [],
		status: "loading",
	},
};

export const LongTitles: Story = {
	name: "Длинные названия",
	args: {
		catalogs: LONG_TITLE_CATALOGS,
	},
};
