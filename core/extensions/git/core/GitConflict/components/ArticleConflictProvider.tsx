import type { ArticleConflictState } from "@app/commands/versionControl/mergeConflict/getArticleConflictState";
import type { OnDidCommandEv } from "@core-ui/ApiServices/FetchService";
import GitIndexService from "@core-ui/ContextServices/GitIndexService";
import PageDataContextService from "@core-ui/ContextServices/PageDataContext";
import { useApi, useApiEvent } from "@core-ui/hooks/useApi";
import useWatch from "@core-ui/hooks/useWatch";
import { useArticlePropsStore } from "@core-ui/stores/ArticlePropsStore/ArticlePropsStore.provider";
import { ArticleConflictContext } from "@ext/git/core/GitConflict/components/articleConflictContext";
import { type ReactNode, useCallback, useRef } from "react";

const REFRESHING_COMMANDS = new Set([
	"storage/sync",
	"storage/publish",
	"versionControl/branch/mergeInto",
	"versionControl/branch/checkout",
	"versionControl/mergeConflict/resolveArticleDispute",
]);

/**
 * A read asked for while one is in flight runs once that one ends: `useApi` drops a call made during
 * its own request, and the answer it would have shown stays unread.
 */
const useLatestRead = (call: () => Promise<unknown> | unknown) => {
	const reading = useRef(false);
	const again = useRef(false);
	return useCallback(async () => {
		if (reading.current) {
			again.current = true;
			return;
		}
		reading.current = true;
		try {
			do {
				again.current = false;
				await call();
			} while (again.current);
		} finally {
			reading.current = false;
		}
	}, [call]);
};

export const ArticleConflictProvider = ({ children }: { children: ReactNode }) => {
	const path = useArticlePropsStore((state) => state.data.ref.path);
	const hasConflict = GitIndexService.hasConflictByPath(path ?? "");
	// A built site has no repository behind it, and the command that answers this asks for a signed-in
	// user: asking anyway ends in "Sign in to do this" over an article nobody can edit anyway.
	const { isReadOnly } = PageDataContextService.value.conf;

	const { call, data } = useApi<ArticleConflictState | null>({
		url: (api) => api.getArticleConflictState(),
	});
	const read = useLatestRead(call);

	// `useWatch` runs on the first render, so this is the read on mount as well. With `auto` on top of
	// it every article open cost two round-trips, conflicted or not.
	useWatch(() => {
		if (!isReadOnly) void read();
	}, [hasConflict, path, isReadOnly]);

	const onCommand = useCallback(
		({ command }: OnDidCommandEv) => {
			if (!isReadOnly && REFRESHING_COMMANDS.has(command)) void read();
		},
		[read, isReadOnly],
	);
	useApiEvent("on-did-command", onCommand);

	return (
		<ArticleConflictContext.Provider value={{ data, refresh: read }}>{children}</ArticleConflictContext.Provider>
	);
};

export default ArticleConflictProvider;
