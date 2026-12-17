import {
	DropdownEmpty,
	DropdownMenuItem,
	DropdownMenuSearchItem,
	DropdownMenuSeparator,
	DropdownMenuSubContent,
	useSearchableMenu,
} from "@ui-kit/Dropdown";
import { Icon } from "@ui-kit/Icon";
import { Loader } from "@ui-kit/Loader";
import { ScrollShadowContainer } from "@ui-kit/ScrollShadowContainer";
import { TextOverflowTooltip } from "@ui-kit/Tooltip";
import { useEffect, useMemo } from "react";

export interface CatalogPickerItem {
	name: string;
	title: string;
}

export type CatalogPickerStatus = "loading" | "error" | "ready";

export interface CatalogPickerLabels {
	searchPlaceholder: string;
	createNew: string;
	empty: string;
	noResults: string;
	loading: string;
	error: string;
}

export interface CatalogPickerSubContentProps {
	catalogs: CatalogPickerItem[];
	status: CatalogPickerStatus;
	open?: boolean;
	labels: CatalogPickerLabels;
	onSelectCatalog: (catalog: CatalogPickerItem) => void;
	onCreateNew: () => void;
}

const CatalogPickerSubContent = ({
	catalogs,
	status,
	open,
	labels,
	onSelectCatalog,
	onCreateNew,
}: CatalogPickerSubContentProps) => {
	const {
		search,
		setSearch,
		contentRef,
		inputRef,
		handleContentKeyDown,
		handleInputKeyDown,
		handleFocusOutside,
		filterItems,
	} = useSearchableMenu();

	useEffect(() => {
		if (open === false) setSearch("");
	}, [open, setSearch]);

	const filteredCatalogs = useMemo(
		() => filterItems(catalogs.map((catalog) => ({ ...catalog, label: catalog.title }))),
		[catalogs, filterItems],
	);

	const renderBody = () => {
		if (status === "loading") {
			return (
				<DropdownMenuItem disabled onClick={(ev) => ev.stopPropagation()}>
					<Loader className="p-0" size="sm" />
					{labels.loading}
				</DropdownMenuItem>
			);
		}

		if (status === "error") {
			return <DropdownEmpty>{labels.error}</DropdownEmpty>;
		}

		if (catalogs.length === 0) {
			return <DropdownEmpty>{labels.empty}</DropdownEmpty>;
		}

		if (filteredCatalogs.length === 0) {
			return <DropdownEmpty>{labels.noResults}</DropdownEmpty>;
		}

		return filteredCatalogs.map((catalog) => (
			<DropdownMenuItem
				key={catalog.name}
				onClick={(ev) => ev.stopPropagation()}
				onSelect={() => onSelectCatalog(catalog)}
				textValue={catalog.title}
			>
				<TextOverflowTooltip className="block w-full min-w-0 flex-1">{catalog.title}</TextOverflowTooltip>
			</DropdownMenuItem>
		));
	};

	return (
		<DropdownMenuSubContent
			className="flex w-72 flex-col !overflow-y-hidden overflow-x-hidden"
			onFocusOutside={handleFocusOutside}
			onKeyDown={handleContentKeyDown}
			ref={contentRef}
			style={{ maxWidth: "var(--radix-dropdown-menu-content-available-width)" }}
		>
			<div className="shrink-0">
				<DropdownMenuSearchItem
					aria-label={labels.searchPlaceholder}
					onChange={(e) => setSearch(e.target.value)}
					onClick={(e) => e.stopPropagation()}
					onKeyDown={handleInputKeyDown}
					placeholder={labels.searchPlaceholder}
					ref={inputRef}
					value={search}
				/>
				<DropdownMenuSeparator />
			</div>
			<ScrollShadowContainer
				className="max-h-96 min-h-0 flex-1 overflow-x-hidden overflow-y-auto"
				data-testid="catalog-picker-list"
			>
				{renderBody()}
			</ScrollShadowContainer>
			<div className="mt-auto shrink-0">
				<DropdownMenuSeparator />
				<DropdownMenuItem
					onClick={(ev) => ev.stopPropagation()}
					onSelect={onCreateNew}
					textValue={labels.createNew}
				>
					<Icon icon="plus" />
					{labels.createNew}
				</DropdownMenuItem>
			</div>
		</DropdownMenuSubContent>
	);
};

export default CatalogPickerSubContent;
