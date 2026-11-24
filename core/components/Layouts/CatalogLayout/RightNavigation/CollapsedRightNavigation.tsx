import { LinksSectionContent } from "@components/Layouts/CatalogLayout/RightNavigation/sections/LinksSection";
import { usePlatform } from "@core-ui/hooks/usePlatform";
import { CatalogView } from "@ext/catalog/views/components/CatalogView";
import t from "@ext/localization/locale/translate";
import TableOfContents from "@ext/navigation/article/render/TableOfContents";
import SwitchVersion from "@ext/versioning/components/SwitchVersion";
import { GlassToolbarIcon, type GlassToolbarIconProps, GlassToolbarToggleButton } from "@ui-kit/GlassToolbar";
import { Popover, PopoverContent, PopoverTrigger } from "@ui-kit/Popover";
import { ComponentVariantProvider } from "@ui-kit/Providers";
import { Tooltip, TooltipContent, TooltipTrigger } from "@ui-kit/Tooltip";
import { type ReactNode, useState } from "react";
import { CollapsedArticleActions } from "./CollapsedArticleActions";
import { CollapsedNavigationTrigger } from "./CollapsedNavigationTrigger";
import { ArticlePropertiesSectionContent } from "./sections/ArticlePropertiesSection";
import type { CollapsedRightNavigationContent } from "./useCollapsedRightNavigationContent";

const POPOVER_CLASS = "flex max-h-[60vh] w-64 flex-col";

interface CollapsedPopoverProps {
	icon: GlassToolbarIconProps["icon"];
	tooltip: string;
	children: ReactNode;
	testId?: string;
}

const CollapsedPopover = ({ icon, tooltip, children, testId }: CollapsedPopoverProps) => {
	const [isOpen, setIsOpen] = useState(false);

	return (
		<Popover onOpenChange={setIsOpen} open={isOpen}>
			<Tooltip>
				<TooltipTrigger asChild>
					<PopoverTrigger asChild>
						<GlassToolbarToggleButton active={isOpen} aria-label={tooltip} data-testid={testId} focusable>
							<GlassToolbarIcon icon={icon} />
						</GlassToolbarToggleButton>
					</PopoverTrigger>
				</TooltipTrigger>
				<TooltipContent focus="high">{tooltip}</TooltipContent>
			</Tooltip>
			<PopoverContent align="end" className={POPOVER_CLASS}>
				{children}
			</PopoverContent>
		</Popover>
	);
};

export const CollapsedRightNavigation = ({ content }: { content: CollapsedRightNavigationContent }) => {
	const { showViews, showTableOfContents, showVersions, showProperties, properties, links, articleActions } = content;
	const { isDocportal } = usePlatform();
	const viewsTooltip = isDocportal ? t("catalog.views.select.tooltip") : t("catalog.views.trigger");

	return (
		<ComponentVariantProvider variant="glass">
			{showViews && (
				<Tooltip>
					<CatalogView
						trigger={
							<TooltipTrigger asChild>
								<CollapsedNavigationTrigger icon="layout-grid" label={viewsTooltip} />
							</TooltipTrigger>
						}
					/>
					<TooltipContent focus="high">{viewsTooltip}</TooltipContent>
				</Tooltip>
			)}
			{showTableOfContents && (
				<CollapsedPopover icon="list" tooltip={t("in-article")}>
					<TableOfContents className="min-h-0 overflow-y-auto px-2.5" />
				</CollapsedPopover>
			)}
			{showVersions && (
				<Tooltip>
					<SwitchVersion
						trigger={
							<TooltipTrigger asChild>
								<CollapsedNavigationTrigger icon="layers" label={t("versions.switch")} />
							</TooltipTrigger>
						}
					/>
					<TooltipContent focus="high">{t("versions.switch")}</TooltipContent>
				</Tooltip>
			)}
			{showProperties && (
				<CollapsedPopover
					icon="list-plus"
					testId="catalog-properties-section-trigger"
					tooltip={t("properties.name")}
				>
					<div className="min-h-0 flex-1 overflow-y-auto">
						<ArticlePropertiesSectionContent {...properties} className="px-1" />
					</div>
				</CollapsedPopover>
			)}
			{links.hasContent && (
				<CollapsedPopover icon="link" tooltip={t("links")}>
					<div className="min-h-0 flex-1 overflow-y-auto">
						<LinksSectionContent data={links} />
					</div>
				</CollapsedPopover>
			)}
			<CollapsedArticleActions actions={articleActions} />
		</ComponentVariantProvider>
	);
};
