import { TooltipIconButton } from "@components/Atoms/TooltipIconButton";
import t from "@ext/localization/locale/translate";
import { Breadcrumb, BreadcrumbItem, BreadcrumbLink, BreadcrumbList } from "@ui-kit/Breadcrumb";
import { type PanelId, usePanelToggle } from "@ui-kit/FloatingPanel";
import { TextOverflowTooltip } from "@ui-kit/Tooltip";

export interface BaseArticleBreadcrumbConfig {
	title: string;
	panelId: PanelId;
}

interface BaseArticleBreadcrumbProps {
	breadcrumb: BaseArticleBreadcrumbConfig;
	onCloseClick: () => void;
}

const BaseArticleBreadcrumb = ({ breadcrumb, onCloseClick }: BaseArticleBreadcrumbProps) => {
	const { isOpen, open } = usePanelToggle(breadcrumb.panelId);

	const onBreadcrumbClick = () => {
		if (!isOpen) open();
	};

	return (
		<div className="flex items-center justify-between gap-2">
			<Breadcrumb className="min-w-0 h-5">
				<BreadcrumbList className="!m-0 !p-0 !leading-normal list-none flex-nowrap overflow-hidden text-xs [&>li]:!m-0 [&>li]:!leading-normal [&>li]:h-5">
					<BreadcrumbItem className="min-w-0 p-0">
						<BreadcrumbLink asChild>
							<button
								className="min-w-0 max-w-full cursor-pointer text-muted"
								onClick={onBreadcrumbClick}
								type="button"
							>
								<TextOverflowTooltip className="block">{breadcrumb.title}</TextOverflowTooltip>
							</button>
						</BreadcrumbLink>
					</BreadcrumbItem>
				</BreadcrumbList>
			</Breadcrumb>
			<TooltipIconButton
				// The tooltip is not an accessible name: without this the button has none.
				aria-label={t("close")}
				className="size-7 shrink-0"
				icon="x"
				iconClassName="size-3.5 shrink-0"
				onClick={onCloseClick}
				size="md"
				tooltip={t("close")}
				variant="text"
			/>
		</div>
	);
};
export default BaseArticleBreadcrumb;
