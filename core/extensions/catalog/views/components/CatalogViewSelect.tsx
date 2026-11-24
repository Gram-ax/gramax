import { RightNavigationButton } from "@components/Layouts/CatalogLayout/RightNavigation/RightNavigationButton";
import { useCatalogPropsStore } from "@core-ui/stores/CatalogPropsStore/CatalogPropsStore.provider";
import { useApplyView } from "@ext/catalog/views/logic/hooks/useApplyView";
import { useCatalogViews } from "@ext/catalog/views/logic/hooks/useCatalogViews";
import t from "@ext/localization/locale/translate";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuRadioGroup,
	DropdownMenuRadioItem,
	DropdownMenuSeparator,
	DropdownMenuSkeletonItem,
	DropdownMenuTrigger,
} from "@ui-kit/Dropdown";
import { Icon } from "@ui-kit/Icon";
import { LoadMoreTrigger } from "@ui-kit/LoadMoreTrigger";
import { ComponentVariantProvider } from "@ui-kit/Providers";
import { TextOverflowTooltip } from "@ui-kit/Tooltip";
import { type ReactElement, useState } from "react";

interface CatalogViewSelectProps {
	trigger?: ReactElement;
	testId: string;
}

export const CatalogViewSelect = ({ trigger, testId }: CatalogViewSelectProps) => {
	const [isOpen, setIsOpen] = useState(false);
	const { items, isLoading, hasMoreRef, onLoadMore } = useCatalogViews(isOpen);
	const appliedView = useCatalogPropsStore((state) => state.data?.resolvedView);
	const applyView = useApplyView();
	const views = items.filter((view) => !view.options?.temp);
	const appliedViewId = appliedView?.id ?? "";

	const onValueChange = (viewId: string) => {
		if (viewId !== appliedViewId) void applyView(viewId);
	};

	// applying the current view again is what resets it
	const onReset = () => void applyView(appliedViewId);

	return (
		<DropdownMenu modal={false} onOpenChange={setIsOpen} open={isOpen}>
			<DropdownMenuTrigger asChild data-testid={testId}>
				{trigger ?? (
					<RightNavigationButton asTrigger startIcon="eye" trailingIcon="chevron-down">
						<TextOverflowTooltip>
							{appliedView?.name || t("catalog.views.select.placeholder")}
						</TextOverflowTooltip>
					</RightNavigationButton>
				)}
			</DropdownMenuTrigger>
			<ComponentVariantProvider variant="glass">
				<DropdownMenuContent align="start" className="w-56">
					<DropdownMenuRadioGroup onValueChange={onValueChange} value={appliedViewId}>
						{views.map((view) => (
							<DropdownMenuRadioItem data-testid="catalog-view-item" key={view.id} value={view.id}>
								<TextOverflowTooltip>{view.name}</TextOverflowTooltip>
							</DropdownMenuRadioItem>
						))}
						{isLoading && <DropdownMenuSkeletonItem />}
						<LoadMoreTrigger hasMore={hasMoreRef.current} isLoading={isLoading} onLoad={onLoadMore} />
					</DropdownMenuRadioGroup>
					{appliedView && (
						<>
							<DropdownMenuSeparator />
							<DropdownMenuItem data-testid="catalog-view-reset" onSelect={onReset}>
								<Icon icon="rotate-ccw" />
								{t("catalog.views.select.reset")}
							</DropdownMenuItem>
						</>
					)}
				</DropdownMenuContent>
			</ComponentVariantProvider>
		</DropdownMenu>
	);
};
