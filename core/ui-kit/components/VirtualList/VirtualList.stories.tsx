import type { Meta, StoryObj } from "@storybook/react-vite";
import { Button } from "@ui-kit/Button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@ui-kit/Dropdown";
import { PanelList, PanelListItem, PanelListItemActionsTrigger } from "@ui-kit/FloatingPanel";
import { Input } from "@ui-kit/Input";
import { ComponentVariantProvider } from "@ui-kit/Providers";
import { useCallback, useMemo, useRef, useState } from "react";
import { VirtualList } from ".";

const items = Array.from({ length: 10000 }, (_, index) => ({
	id: String(index),
	title: `Фрагмент ${index + 1}`,
	description:
		index % 2 ? "Краткое описание" : "Длинное описание фрагмента, которое занимает две строки в узкой панели.",
}));
const getItemKey = (item: (typeof items)[number]) => item.id;
const estimateSize = () => 64;

const VariableHeightPanel = () => {
	const listRef = useRef<HTMLDivElement>(null);
	const getScrollElement = useCallback(() => listRef.current, []);
	const [query, setQuery] = useState("");
	const [selected, setSelected] = useState<string>();
	const filtered = useMemo(() => items.filter((item) => item.title.includes(query)), [query]);

	return (
		<ComponentVariantProvider variant="glass">
			<div className="flex h-96 w-80 min-w-64 resize-x flex-col overflow-hidden rounded-xl border bg-background p-2">
				<Input
					aria-label="Поиск фрагментов"
					onChange={(event) => setQuery(event.target.value)}
					placeholder="Поиск фрагментов..."
					value={query}
					variant="panel"
				/>
				<Button disabled={!selected} onClick={() => setSelected(undefined)} variant="ghost">
					Закрыть редактор
				</Button>
				<PanelList aria-label="Фрагменты" ref={listRef}>
					<VirtualList
						estimateSize={estimateSize}
						getItemKey={getItemKey}
						getScrollElement={getScrollElement}
						items={filtered}
						measureItems
						scrollToKey={selected}
					>
						{(item) => (
							<PanelListItem
								actions={
									<DropdownMenu modal={false}>
										<DropdownMenuTrigger asChild>
											<PanelListItemActionsTrigger aria-label={`Действия: ${item.title}`} />
										</DropdownMenuTrigger>
										<DropdownMenuContent>
											<DropdownMenuItem>Посмотреть использования</DropdownMenuItem>
										</DropdownMenuContent>
									</DropdownMenu>
								}
								description={item.description}
								onOpen={() => setSelected(item.id)}
								selected={selected === item.id}
								title={item.title}
							/>
						)}
					</VirtualList>
				</PanelList>
			</div>
		</ComponentVariantProvider>
	);
};

const meta: Meta<typeof VariableHeightPanel> = {
	title: "core/ui-kit/VirtualList",
	component: VariableHeightPanel,
};

export default meta;
type Story = StoryObj<typeof VariableHeightPanel>;

export const VariableHeightRows: Story = {};
