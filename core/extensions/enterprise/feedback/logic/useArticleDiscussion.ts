import type { SpecifyOrCreateApi } from "@core-ui/hooks/useApi";
import { BACKGROUND_READ, useApi, useDeferApi } from "@core-ui/hooks/useApi";
import { orderThreads } from "@ext/enterprise/feedback/logic/discussion";
import { toastNotSaved } from "@ext/enterprise/feedback/logic/toastNotSaved";
import type { ArticleDiscussionState, FeedbackWriteResult, NewComment } from "@ext/enterprise/feedback/types";
import type { JSONContent } from "@tiptap/core";
import { useCallback, useMemo, useRef } from "react";

const QUIET_READ = Object.freeze({ ...BACKGROUND_READ, consumeError: true });
const WRITE = Object.freeze({ consumeError: true });

export const useArticleDiscussion = () => {
	const { data: state, call: reload } = useApi<ArticleDiscussionState>({
		url: (api) => api.getArticleComments(),
		opts: QUIET_READ,
		auto: true,
	});
	const { call: send } = useDeferApi<FeedbackWriteResult>({ opts: WRITE });
	const isWriting = useRef(false);

	const threads = useMemo(() => (state?.kind === "ready" ? orderThreads(state.threads) : []), [state]);

	// The writes go one at a time, then the discussion is read once: a mark of all is as many marks as discussions.
	const writeEach = useCallback(
		async (url: SpecifyOrCreateApi, bodies: object[]): Promise<boolean> => {
			if (isWriting.current) return false;
			isWriting.current = true;
			try {
				let saved = true;
				for (const body of bodies) {
					const result = await send({ url, opts: { parse: "json", body } });
					saved &&= result?.success === true;
				}
				if (!saved) toastNotSaved();
				await reload();
				return saved;
			} finally {
				isWriting.current = false;
			}
		},
		[send, reload],
	);
	const write = useCallback((url: SpecifyOrCreateApi, body: object) => writeEach(url, [body]), [writeEach]);

	const add = useCallback((comment: NewComment) => write((api) => api.addArticleComment(), comment), [write]);
	const edit = useCallback(
		(id: string, content: JSONContent[]) => write((api) => api.editArticleComment(), { id, content }),
		[write],
	);
	const remove = useCallback((id: string) => write((api) => api.deleteArticleComment(), { id }), [write]);
	const markProcessed = useCallback(
		(id: string, processed: boolean) => write((api) => api.setArticleCommentProcessed(), { id, processed }),
		[write],
	);

	const markAllProcessed = useCallback(
		(ids: string[]) =>
			writeEach(
				(api) => api.setArticleCommentProcessed(),
				ids.map((id) => ({ id, processed: true })),
			),
		[writeEach],
	);

	const removeAll = useCallback(
		(ids: string[]) =>
			writeEach(
				(api) => api.deleteArticleComment(),
				ids.map((id) => ({ id })),
			),
		[writeEach],
	);

	return { state, threads, add, edit, remove, removeAll, markProcessed, markAllProcessed, reload };
};
