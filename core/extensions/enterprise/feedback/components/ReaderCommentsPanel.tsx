import ArticlePropsService from "@core-ui/ContextServices/ArticleProps";
import { ArticleDiscussion } from "@ext/enterprise/feedback/components/discussion/ArticleDiscussion";
import { CommentBoundary } from "@ext/enterprise/feedback/components/discussion/CommentBoundary";
import { useReaderCommentsCountStore } from "@ext/enterprise/feedback/logic/readerCommentsCount";
import { READER_COMMENTS_PANEL_ID, useReaderCommentsOn } from "@ext/enterprise/feedback/logic/useReaderCommentsOn";
import t from "@ext/localization/locale/translate";
import { FloatingPanel, usePanelToggle } from "@ui-kit/FloatingPanel";
import { ComponentVariantProvider } from "@ui-kit/Providers";
import { type ReactNode, useCallback, useState } from "react";

const OpenDiscussion = ({ onHeaderActions }: { onHeaderActions: (actions: ReactNode) => void }) => {
	const { isOpen } = usePanelToggle(READER_COMMENTS_PANEL_ID);
	const articlePath = ArticlePropsService.value.logicPath;
	const setCount = useReaderCommentsCountStore((state) => state.setCount);
	const onCount = useCallback(
		(count: number, total: number) => setCount(articlePath, count, total),
		[setCount, articlePath],
	);
	if (!isOpen) return null;

	return (
		<CommentBoundary>
			<ArticleDiscussion
				key={articlePath}
				onCount={onCount}
				onHeaderActions={onHeaderActions}
				placement="panel"
			/>
		</CommentBoundary>
	);
};

export const ReaderCommentsPanel = () => {
	// The discussion lives inside the panel, its header outside: the open discussion hands its buttons up.
	const [headerActions, setHeaderActions] = useState<ReactNode>(null);
	if (!useReaderCommentsOn()) return null;

	return (
		<ComponentVariantProvider variant="glass">
			<FloatingPanel
				headerActions={headerActions}
				icon="comment"
				id={READER_COMMENTS_PANEL_ID}
				// A short title: the panel shows its four header buttons only while the whole title fits beside them.
				title={t("article.feedback.comments.panel")}
			>
				<div className="flex min-h-0 flex-1 flex-col">
					<div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
						<OpenDiscussion onHeaderActions={setHeaderActions} />
					</div>
				</div>
			</FloatingPanel>
		</ComponentVariantProvider>
	);
};
