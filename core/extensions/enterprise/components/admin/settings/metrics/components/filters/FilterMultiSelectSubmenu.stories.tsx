import type { Meta, StoryObj } from "@storybook/react-vite";
import { DropdownMenu, DropdownMenuContent, DropdownMenuTriggerButton } from "@ui-kit/Dropdown";
import { PersonLabel } from "@ui-kit/PersonLabel";
import { useCallback, useState } from "react";
import { userEvent, within } from "storybook/test";
import FilterMultiSelectSubmenu from "./FilterMultiSelectSubmenu";

const DEMO_USERS = [
	{ email: "demo-history-author-0@demo.test", name: "Анна Сергеева" },
	{ email: "demo-history-author-1@demo.test", name: "Михаил Лебедев" },
	{ email: "demo-history-author-2@demo.test", name: "Дарья Соколова" },
	{ email: "demo-history-author-3@demo.test", name: "Ирина Волкова" },
	{ email: "demo-history-author-4@demo.test", name: "Олег Смирнов" },
	{ email: "demo-history-author-5@demo.test", name: "Елена Орлова" },
	{ email: "demo-history-author-6@demo.test", name: "Алексей Фёдоров" },
	{ email: "konstantinopolskiy@company.ru", name: "Константинопольский Александр Владимирович" },
	{ email: "editor@test.com", name: "Editor" },
	{ email: "reader@test.com", name: "Reader" },
	{ email: "reviewer@test.com", name: "Reviewer" },
	{ email: "demo-history-team-11@demo.test", name: "" },
	{ email: "demo-history-team-12@demo.test", name: "" },
	{ email: "demo-history-team-13@demo.test", name: "" },
	{ email: "demo-history-team-14@demo.test", name: "" },
];

const USER_NAMES = new Map(DEMO_USERS.map((u) => [u.email, u.name]));

const FilterMenuPreview = ({ initialSelected = [] }: { initialSelected?: string[] }) => {
	const [selected, setSelected] = useState<string[]>(initialSelected);

	const fetchItems = useCallback(async (search?: string) => {
		const query = (search ?? "").trim().toLowerCase();
		const filtered = query
			? DEMO_USERS.filter(
					(user) => user.name.toLowerCase().includes(query) || user.email.toLowerCase().includes(query),
				)
			: DEMO_USERS;
		return { items: filtered.map((u) => u.email), hasMore: false, nextCursor: null };
	}, []);

	const onToggle = useCallback((value: string) => {
		setSelected((prev) => (prev.includes(value) ? prev.filter((item) => item !== value) : [...prev, value]));
	}, []);

	return (
		<div className="flex min-h-96 items-start justify-end p-8">
			<DropdownMenu defaultOpen>
				<DropdownMenuTriggerButton startIcon="filter" variant="outline">
					Фильтры
				</DropdownMenuTriggerButton>
				<DropdownMenuContent align="end" className="min-w-56 font-sans font-normal">
					<FilterMultiSelectSubmenu
						clearText="Сбросить выбор"
						fetchItems={fetchItems}
						icon="users"
						label="Авторы событий"
						noResultsText="Пользователи не найдены"
						onClear={() => setSelected([])}
						onToggle={onToggle}
						renderItem={(mail) => <PersonLabel mail={mail} name={USER_NAMES.get(mail) ?? ""} />}
						searchPlaceholder="Поиск пользователей…"
						selected={selected}
					/>
				</DropdownMenuContent>
			</DropdownMenu>
		</div>
	);
};

const meta = {
	title: "core/extensions/enterprise/admin/settings/metrics/FilterMultiSelectSubmenu",
	component: FilterMenuPreview,
	parameters: { layout: "padded" },
} satisfies Meta<typeof FilterMenuPreview>;

export default meta;
type Story = StoryObj<typeof meta>;

export const OpenWithSelection: Story = {
	args: {
		initialSelected: ["demo-history-author-0@demo.test"],
	},
	play: async ({ canvasElement }) => {
		const body = within(canvasElement.ownerDocument.body);
		const trigger = await body.findByText("Авторы событий");
		await userEvent.hover(trigger);
		await userEvent.click(trigger);
		await body.findByText("Анна Сергеева");
	},
};

export const OpenEmpty: Story = {
	args: {
		initialSelected: [],
	},
	play: async ({ canvasElement }) => {
		const body = within(canvasElement.ownerDocument.body);
		const trigger = await body.findByText("Авторы событий");
		await userEvent.hover(trigger);
		await userEvent.click(trigger);
		await body.findByText("Анна Сергеева");
	},
};
