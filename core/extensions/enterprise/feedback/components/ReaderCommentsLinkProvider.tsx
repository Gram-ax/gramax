import ArticlePropsService from "@core-ui/ContextServices/ArticleProps";
import { BACKGROUND_READ, useApi } from "@core-ui/hooks/useApi";
import useWatch from "@core-ui/hooks/useWatch";
import { unprocessed } from "@ext/enterprise/feedback/logic/discussion";
import { useReaderCommentsCountStore } from "@ext/enterprise/feedback/logic/readerCommentsCount";
import { ReaderCommentsLinkContext } from "@ext/enterprise/feedback/logic/useReaderCommentsLink";
import { READER_COMMENTS_PANEL_ID, useReaderCommentsOn } from "@ext/enterprise/feedback/logic/useReaderCommentsOn";
import { useRereadOnReturn } from "@ext/enterprise/feedback/logic/useRereadOnReturn";
import type { ArticleDiscussionState, DiscussionThread } from "@ext/enterprise/feedback/types";
import t from "@ext/localization/locale/translate";
import type { TitledLink } from "@ext/navigation/NavigationLinks";
import { usePanelToggle } from "@ui-kit/FloatingPanel";
import { type ReactNode, useEffect, useRef } from "react";

const QUIET_READ = Object.freeze({ ...BACKGROUND_READ, consumeError: true });

// Discussions, not messages: five replies are one discussion to process.
const countsOf = (threads: DiscussionThread[]) => ({ count: unprocessed(threads).length, total: threads.length });

/** Asks for the discussion of one article and goes away with it, so that a late answer of the previous article has nowhere to land. */
const ReaderCommentsLoader = ({ onAnswer }: { onAnswer: (count: number, total: number) => void }) => {
	const alive = useRef(true);
	useEffect(() => {
		alive.current = true;
		return () => {
			alive.current = false;
		};
	}, []);

	const { call } = useApi<ArticleDiscussionState>({ url: (api) => api.getArticleComments(), opts: QUIET_READ });
	const read = async () => {
		const state = await call();
		// Off for the workspace or a guest: there is no discussion to go to, and no row.
		if (!alive.current || state?.kind !== "ready") return;
		const { count, total } = countsOf(state.threads);
		onAnswer(count, total);
	};
	useWatch(read, []);
	useRereadOnReturn(read);

	return null;
};

export const ReaderCommentsLinkProvider = ({ children }: { children: ReactNode }) => {
	const enabled = useReaderCommentsOn();
	const articlePath = ArticlePropsService.value.logicPath;
	const { isOpen, toggle } = usePanelToggle(READER_COMMENTS_PANEL_ID);

	const { counted, setCount } = useReaderCommentsCountStore();
	const shown = enabled && counted?.path === articlePath ? counted : null;
	// Red with the discussions still to process; once all are processed, how many there are, grey.
	const unprocessedCount = shown?.count ?? 0;
	const count = unprocessedCount || (shown?.total ?? 0);
	// The way to the panel is there without comments too: the panel then says there are none.
	const link: TitledLink | null = shown
		? {
				icon: "comment",
				title: t("article.feedback.comments.readers"),
				count,
				countAlert: unprocessedCount > 0,
				onClick: toggle,
			}
		: null;

	return (
		<ReaderCommentsLinkContext.Provider value={link}>
			{/* The open panel loads the discussion itself and keeps the count: while it is open, only an article not
			counted yet is asked for (the next one the reader went to). */}
			{enabled && (!isOpen || counted?.path !== articlePath) && (
				<ReaderCommentsLoader
					key={articlePath}
					onAnswer={(loaded, total) => setCount(articlePath, loaded, total)}
				/>
			)}
			{children}
		</ReaderCommentsLinkContext.Provider>
	);
};
