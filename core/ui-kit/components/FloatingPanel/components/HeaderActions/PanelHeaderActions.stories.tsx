import type { Meta, StoryObj } from "@storybook/react-vite";
import { DropdownMenuItem } from "@ui-kit/Dropdown";
import {
	FloatingPanel,
	FloatingPanelLayout,
	PanelHeaderButton,
	PanelHeaderMenu,
	PanelHeaderPopover,
	useFloatingPanelStore,
} from "@ui-kit/FloatingPanel";
import { PANEL_DEFAULT_HEIGHT } from "@ui-kit/FloatingPanel/constants";
import { ComponentVariantProvider } from "@ui-kit/Providers";
import { useEffect } from "react";
import { expect, userEvent, within } from "storybook/test";

const PANEL_ID = "storybook-header-actions";

const MenuItems = ({ names }: { names: string[] }) =>
	names.map((name) => <DropdownMenuItem key={name}>{name}</DropdownMenuItem>);

const HeaderActions = () => (
	<>
		<PanelHeaderMenu icon="filter" indicator label="Фильтр">
			<MenuItems names={["Статус", "Автор", "Дата"]} />
		</PanelHeaderMenu>
		<PanelHeaderMenu icon="arrow-down-a-z" label="Сортировка">
			<MenuItems names={["По названию", "По дате"]} />
		</PanelHeaderMenu>
		<PanelHeaderMenu icon="list-tree" label="Группировка">
			<MenuItems names={["Без группировки", "По статусу"]} />
		</PanelHeaderMenu>
		<PanelHeaderButton count={3} icon="big-check2" label="Отметить прочитанным" onClick={() => {}} />
		<PanelHeaderPopover
			contentProps={{ align: "end", className: "w-64 p-3 text-sm" }}
			icon="history"
			label="История"
		>
			Поповер открывается и из шапки, и из меню «…»
		</PanelHeaderPopover>
	</>
);

/** Opens the panel once `FloatingPanel` has registered it: registering resets a panel's state. */
const OpenPanel = ({ width }: { width: number }) => {
	useEffect(() => {
		const { setIsOpen, setSizeAndPosition } = useFloatingPanelStore.getState();
		setSizeAndPosition(PANEL_ID, { width, height: PANEL_DEFAULT_HEIGHT }, { x: 24, y: 24 });
		setIsOpen(PANEL_ID, true);
	}, [width]);

	return null;
};

const PanelWithActions = ({ width, title }: { width: number; title: string }) => (
	<div style={{ height: 600 }}>
		<FloatingPanelLayout>
			<ComponentVariantProvider variant="glass">
				<FloatingPanel
					headerActions={<HeaderActions />}
					icon="chart-no-axes-column"
					id={PANEL_ID}
					title={title}
				>
					<div className="p-4 text-sm text-muted">Содержимое панели</div>
				</FloatingPanel>
			</ComponentVariantProvider>
			<OpenPanel width={width} />
		</FloatingPanelLayout>
	</div>
);

const meta: Meta<typeof PanelWithActions> = {
	title: "core/ui-kit/FloatingPanel/HeaderActions/PanelHeaderActions",
	component: PanelWithActions,
	args: { title: "Отчёт по статьям каталога" },
};

export default meta;

type Story = StoryObj<typeof PanelWithActions>;

export const Expanded: Story = { args: { width: 520 } };

export const Collapsed: Story = { args: { width: 320 } };

export const ShortTitleKeepsActions: Story = { args: { width: 320, title: "Отчёт" } };

export const CollapsedMenuOpen: Story = {
	args: { width: 320 },
	play: async ({ canvasElement }) => {
		const body = within(canvasElement.ownerDocument.body);
		await userEvent.click(await body.findByTestId("floating-panel-overflow", {}, { timeout: 5000 }));
		const grouping = await body.findByText("Группировка");
		grouping.focus();
		await userEvent.keyboard("{ArrowRight}");
		await expect(await body.findByText("По статусу")).toBeTruthy();
	},
};
