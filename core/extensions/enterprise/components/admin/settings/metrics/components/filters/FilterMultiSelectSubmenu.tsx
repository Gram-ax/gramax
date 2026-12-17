import type { PaginatedItemsResponse } from "@ext/enterprise/components/admin/settings/metrics/components/filters/hooks/useInfiniteSelectList";
import { useInfiniteSelectList } from "@ext/enterprise/components/admin/settings/metrics/components/filters/hooks/useInfiniteSelectList";
import t from "@ext/localization/locale/translate";
import {
	DropdownMenuCheckboxItem,
	DropdownMenuItem,
	DropdownMenuSearchItem,
	DropdownMenuSeparator,
	DropdownMenuSub,
	DropdownMenuSubContent,
	DropdownMenuSubTrigger,
} from "@ui-kit/Dropdown";
import { Icon } from "@ui-kit/Icon";
import { Loader } from "@ui-kit/Loader";
import { ScrollShadowContainer } from "@ui-kit/ScrollShadowContainer";
import { TextOverflowTooltip } from "@ui-kit/Tooltip";
import { AnimatePresence, motion } from "motion/react";
import { type ComponentProps, type FC, type ReactNode, useCallback, useMemo } from "react";

export interface FilterMultiSelectSubmenuProps {
	label: string;
	icon: ComponentProps<typeof Icon>["icon"];
	selected: string[];
	fetchItems: (search?: string, limit?: number, cursor?: number) => Promise<PaginatedItemsResponse | null>;
	onToggle: (item: string) => void;
	onClear: () => void;
	clearText: string;
	searchPlaceholder: string;
	noResultsText: string;
	getItemLabel?: (item: string) => string;
	/** Draws an item other than as one line of text: a person as `PersonLabel`. */
	renderItem?: (item: string) => ReactNode;
}

const FilterMultiSelectSubmenu: FC<FilterMultiSelectSubmenuProps> = ({
	label,
	icon,
	selected,
	fetchItems,
	onToggle,
	onClear,
	clearText,
	searchPlaceholder,
	noResultsText,
	getItemLabel,
	renderItem,
}) => {
	const { items, searchQuery, isLoading, isLoadingMore, handleSearchChange, handleScroll, reset, loadInitial } =
		useInfiniteSelectList({ onFetch: fetchItems });

	const handleOpenChange = useCallback(
		(open: boolean) => {
			if (open) {
				loadInitial();
			} else {
				reset();
			}
		},
		[loadInitial, reset],
	);

	const renderLabel = useCallback(
		(item: string) =>
			renderItem ? (
				renderItem(item)
			) : (
				<TextOverflowTooltip className="min-w-0">
					{getItemLabel ? getItemLabel(item) : item}
				</TextOverflowTooltip>
			),
		[getItemLabel, renderItem],
	);

	const unifiedList = useMemo(() => {
		const list: { value: string; isSelected: boolean }[] = [];

		selected.forEach((item) => {
			if (item) list.push({ value: item, isSelected: true });
		});

		items.forEach((item) => {
			if (item && !selected.includes(item)) list.push({ value: item, isSelected: false });
		});

		return list;
	}, [selected, items]);

	const hasSelected = selected.length > 0;
	const unselectedItems = unifiedList.filter((i) => !i.isSelected);
	const showNoResultsState = !isLoading && unselectedItems.length === 0 && (searchQuery.trim() || items.length === 0);

	return (
		<DropdownMenuSub onOpenChange={handleOpenChange}>
			<DropdownMenuSubTrigger>
				<Icon className="mr-2 h-4 w-4 shrink-0" icon={icon} />
				<span>{label}</span>
				{hasSelected && <span className="ml-auto text-xs text-muted tabular-nums">{selected.length}</span>}
			</DropdownMenuSubTrigger>
			<DropdownMenuSubContent
				className="flex max-h-96 w-80 flex-col overflow-x-hidden overflow-y-hidden max-sm:data-[side=left]:translate-x-48 max-sm:data-[side=right]:-translate-x-48"
				collisionPadding={8}
				style={{ maxWidth: "calc(100vw - 1rem)" }}
			>
				<div className="shrink-0" onKeyDown={(e) => e.stopPropagation()}>
					<DropdownMenuSearchItem
						autoFocus
						onChange={(e) => handleSearchChange(e.target.value)}
						placeholder={searchPlaceholder}
						value={searchQuery}
					/>
					<DropdownMenuSeparator />
				</div>
				<ScrollShadowContainer
					className="min-h-0 flex-1 overflow-x-hidden overflow-y-auto"
					onScroll={handleScroll}
				>
					{unifiedList
						.filter((i) => i.isSelected)
						.map((item) => (
							<DropdownMenuCheckboxItem
								checked={true}
								key={item.value}
								onSelect={(e) => {
									e.preventDefault();
									onToggle(item.value);
								}}
							>
								{renderLabel(item.value)}
							</DropdownMenuCheckboxItem>
						))}

					{isLoading && unselectedItems.length === 0 ? (
						<div className="flex items-center justify-center gap-2 py-4">
							<Loader />
							{t("metrics.filters.users.loading")}
						</div>
					) : showNoResultsState ? (
						<div className="py-4 text-center text-muted">{noResultsText}</div>
					) : (
						<>
							{unselectedItems.map((item) => (
								<DropdownMenuCheckboxItem
									checked={false}
									key={item.value}
									onSelect={(e) => {
										e.preventDefault();
										onToggle(item.value);
									}}
								>
									{renderLabel(item.value)}
								</DropdownMenuCheckboxItem>
							))}

							{isLoadingMore && (
								<div className="flex items-center justify-center gap-2 py-2">
									<Loader />
								</div>
							)}
						</>
					)}
				</ScrollShadowContainer>
				<AnimatePresence initial={false}>
					{hasSelected && (
						<motion.div
							animate={{ opacity: 1, height: "auto" }}
							className="-mx-1 shrink-0 px-1"
							exit={{ opacity: 0, height: 0 }}
							initial={{ opacity: 0, height: 0 }}
							key="clear-selection"
							style={{ overflow: "hidden" }}
							transition={{ duration: 0.15, ease: "easeOut" }}
						>
							<DropdownMenuSeparator />
							<DropdownMenuItem
								className="whitespace-nowrap text-sm"
								onSelect={(e) => {
									e.preventDefault();
									onClear();
								}}
							>
								<Icon icon="eraser" />
								{clearText}
							</DropdownMenuItem>
						</motion.div>
					)}
				</AnimatePresence>
			</DropdownMenuSubContent>
		</DropdownMenuSub>
	);
};

export default FilterMultiSelectSubmenu;
