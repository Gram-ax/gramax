import WidthWrapper from "@components/WidthWrapper/WidthWrapper";
// biome-ignore lint/style/noRestrictedImports: the styled block holds the `rotate` keyframes CustomDragLayer animates, which Tailwind would push into global CSS under that generic name
import styled from "@emotion/styled";
import t from "@ext/localization/locale/translate";
import { BlockFrame } from "@ext/markdown/core/element/BlockFrame";
import BlockCommentView from "@ext/markdown/elements/comment/edit/components/View/BlockCommentView";
import Column from "@ext/markdown/elements/view/render/components/Displays/Helpers/Kanban/Column";
import { CustomDragLayer } from "@ext/markdown/elements/view/render/components/Displays/Helpers/Kanban/CustomDragLayer";
import ViewEmptyState from "@ext/markdown/elements/view/render/components/ViewEmptyState";
import { useViewKanbanBoard } from "@ext/markdown/elements/view/render/logic/hooks/useViewKanbanBoard";
import { useDragDrop } from "@ext/navigation/catalog/drag/logic/ModifiedBackend";
import PropertyServiceProvider from "@ext/properties/components/PropertyService";
import getGroupTitle from "@ext/properties/logic/grouping/getGroupTitle";
import type { PropertyValue, ViewRenderGroup } from "@ext/properties/models";
import { DndProvider } from "react-dnd";

interface KanbanProps {
	defs: PropertyValue[];
	groupby: string[];
	content: ViewRenderGroup[];
	disabled: boolean;
	className?: string;
	commentId?: string;
	updateArticle?: (
		articlePath: string,
		property: string,
		value: string,
		isDelete?: boolean,
		moveFrom?: string | null,
	) => void;
}

const Kanban = (props: KanbanProps) => {
	const { disabled, content, groupby, className, updateArticle, commentId, defs } = props;
	const catalogProperties = PropertyServiceProvider.value?.properties;

	const { backend, options } = useDragDrop();

	const { data, onCardDrop, updateHandler } = useViewKanbanBoard({
		content,
		disabled,
		groupby,
		defs,
		catalogProperties,
		updateArticle,
	});

	if (!content?.[0]?.subgroups)
		return (
			<ViewEmptyState
				description={t("properties.view.empty-state.no-groupby.description")}
				icon="square-kanban"
				title={t("properties.view.empty-state.no-groupby.title")}
			/>
		);

	return (
		<DndProvider backend={backend} options={options}>
			<div className="tree-root">
				<WidthWrapper>
					<BlockFrame asChild>
						<div className={className}>
							<BlockCommentView commentId={commentId}>
								<div className="kanban-wrapper">
									{data.map((group, index) => {
										if (!group.subgroups) return null;
										return (
											<Column
												cards={group.subgroups?.[0].articles}
												disabled={disabled}
												id={index}
												key={group.group?.[0]}
												name={getGroupTitle(group, catalogProperties)}
												onCardDrop={onCardDrop}
												updateProperty={updateHandler}
											/>
										);
									})}
								</div>
								<CustomDragLayer />
							</BlockCommentView>
						</div>
					</BlockFrame>
				</WidthWrapper>
			</div>
		</DndProvider>
	);
};

export default styled(Kanban)`
	width: max-content;
	max-width: none;
	border-radius: var(--radius-small);

	&[data-focusable="true"] {
		outline-offset: -4px !important;
	}

	.block-comment-view {
		outline-offset: -2px;
	}

	.kanban-wrapper {
		display: flex;
		flex-direction: row;
		width: min-content;

		> .column:not(:last-child) {
			border-right: 1px solid var(--color-line);
		}
	}

	@keyframes rotate {
		0% {
			transform: rotate(0);
		}
		100% {
			transform: rotate(-3deg);
		}
	}
`;
