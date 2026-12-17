import Anchor from "@components/controls/Anchor";
import { cn } from "@core-ui/utils/cn";
import t from "@ext/localization/locale/translate";
import { BlockFrame } from "@ext/markdown/core/element/BlockFrame";
import BlockCommentView from "@ext/markdown/elements/comment/edit/components/View/BlockCommentView";
import GanttSvg from "@ext/markdown/elements/diagrams/diagrams/mermaid/gantt/GanttSvg";
import ViewEmptyState from "@ext/markdown/elements/view/render/components/ViewEmptyState";
import useViewGantt, { UNDATED_ARTICLE } from "@ext/markdown/elements/view/render/logic/gantt/useViewGantt";
import type { ViewDisplayProps } from "@ext/properties/models/displays";
import { tooltipSurface } from "@ui-kit/Tooltip";
import type { DragEvent } from "react";

const Gantt = ({
	content,
	select,
	orderby,
	disabled,
	updateArticle,
	className,
	commentId,
	isPrint,
}: ViewDisplayProps) => {
	const isEditable = !disabled && !!updateArticle;
	const { view, layout, chartKey, hintRef, chartRef, onPointerDown, drop } = useViewGantt({
		content,
		select,
		orderby,
		updateArticle: isEditable ? updateArticle : undefined,
	});

	if (!view)
		return (
			<ViewEmptyState
				description={t("properties.view.gantt.no-dates.description")}
				icon="chart-gantt"
				title={t("properties.view.gantt.no-dates.title")}
			/>
		);

	return (
		<BlockFrame asChild>
			<div className={className}>
				<BlockCommentView commentId={commentId}>
					<div
						className="relative [&_[data-gantt-task]]:cursor-pointer"
						onPointerDown={onPointerDown}
						ref={chartRef}
						{...drop}
					>
						<div
							className={tooltipSurface(
								"pointer-events-none absolute left-0 top-0 z-10 whitespace-nowrap px-2 py-1.5 text-xs",
							)}
							hidden
							ref={hintRef}
						/>
						<GanttSvg key={chartKey} layout={layout} model={view.model} />
					</div>
					{view.undated.length > 0 && (
						<div className="mt-2 flex flex-wrap items-center gap-2 text-sm">
							<span className="text-muted">{t("properties.view.gantt.undated")}</span>
							{view.undated.map((article) => (
								<span
									className={cn(
										"rounded-md border border-primary-border px-2 py-0.5",
										isEditable && "cursor-grab",
									)}
									draggable={isEditable}
									key={article.itemPath}
									onDragStart={
										isEditable
											? (event: DragEvent) => {
													event.stopPropagation();
													// The link's own address and markup would land in the article if dropped beside the chart.
													event.dataTransfer.clearData();
													event.dataTransfer.setData(UNDATED_ARTICLE, article.itemPath);
												}
											: undefined
									}
								>
									<Anchor
										href={article.linkPath}
										isPrint={isPrint}
										resourcePath={article.resourcePath}
									>
										{article.title || t("article.no-name")}
									</Anchor>
								</span>
							))}
						</div>
					)}
				</BlockCommentView>
			</div>
		</BlockFrame>
	);
};

export default Gantt;
