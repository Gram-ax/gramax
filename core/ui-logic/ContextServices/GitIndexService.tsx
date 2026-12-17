/** biome-ignore-all lint/complexity/noStaticOnlyClass: expected */
/** biome-ignore-all lint/correctness/useHookAtTopLevel: expected */
import type { ClientGitStatus } from "@app/commands/versionControl/statuses";
import { createEventEmitter, type UnsubscribeToken } from "@core/Event/EventEmitter";
import type Path from "@core/FileProvider/Path/Path";
import type ApiUrlCreator from "@core-ui/ApiServices/ApiUrlCreator";
import FetchService, { type OnSettledCommandEv } from "@core-ui/ApiServices/FetchService";
import PageDataContextService from "@core-ui/ContextServices/PageDataContext";
import { useApiEvent } from "@core-ui/hooks/useApi";
import { usePlatform } from "@core-ui/hooks/usePlatform";
import { useApiUrlCreator } from "@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider";
import { useCatalogPropsStore } from "@core-ui/stores/CatalogPropsStore/CatalogPropsStore.provider";
import { useIsRevision } from "@ext/git/actions/Revisions/logic/hooks/useIsRevision";
import getCatalogNameWithoutCommitOid from "@ext/git/actions/Revisions/logic/utils/getCatalogNameWithoutCommitOid";
import type { TotalOverview } from "@ext/git/core/GitDiffItemCreator/RevisionDiffPresenter";
import restorePending from "@ext/git/core/RestoreFromRevision/restorePending";
import { FileStatus } from "@ext/Watchers/model/FileStatus";
import { createContext, type ReactElement, useCallback, useContext, useLayoutEffect, useMemo, useState } from "react";

const GitIndexContext = createContext<{ index: Map<string, FileStatus>; overview: TotalOverview }>({
	index: new Map(),
	overview: {
		added: 0,
		deleted: 0,
		modified: 0,
	},
});

type GitIndexEvents = {
	"index-changed": (payload: { catalogName: string; changed: number }) => void;
};

const indexChangingCommands = new Set([
	"article/updateContent",
	"article/resolveAllConflicts",
	"article/create",
	"article/resource/set",
	"article/resource/createFromPath",
	"article/resource/remove",
	"article/resource/restore",
	"article/resource/copy",
	"article/property/update",
	"article/property/set",
	"article/property/move",
	"article/property/remove",
	"article/features/setContent",
	"item/remove",
	"item/setPermission",
	"item/updateProps",
	"catalog/language/add",
	"catalog/language/remove",
	"catalog/updateNavigation",
	"catalog/updateProps",
	"catalog/reformat",
	"catalog/setSyntax",
	"catalog/views/create",
	"catalog/views/delete",
	"elements/icon/create",
	"elements/fragment/create",
	"elements/fragment/edit",
	"elements/fragment/remove",
	"mergeRequests/create",
	"mergeRequests/deleteMr",
	"mergeRequests/merge",
	"mergeRequests/setApproval",
	"storage/publish",
	"storage/sync",
	"versionControl/mergeConflict/abort",
	"versionControl/mergeConflict/resolve",
	"versionControl/mergeConflict/resolveArticleDispute",
	"versionControl/mergeConflict/resolveFileConflict",
	"versionControl/branch/checkout",
	"versionControl/branch/create",
	"versionControl/branch/mergeInto",
	"versionControl/discard",
	"versionControl/undoDiscard",
	"versionControl/restore",
	"versionControl/add",
	"init",
	"article/provider/create",
	"article/provider/update",
	"article/provider/remove",
	"comments/copy",
	"comments/update",
	"comments/delete",
	"catalog/move",
	"article/move",
	"fs/handleEvents",
]);

export const INDEX_CHANGING_COMMANDS: ReadonlySet<string> = indexChangingCommands;

export default abstract class GitIndexService {
	static readonly events = createEventEmitter<GitIndexEvents>();

	private static _apiUrlCreator: ApiUrlCreator;
	private static _unsubscribe: UnsubscribeToken;
	private static _enabled = false;
	private static _catalogName: string | undefined;
	private static _setIndex: (index: Map<string, FileStatus>) => void;
	private static _setOverview: (overview: TotalOverview) => void;

	private static readonly _debounceTime = 600;
	private static _lastRun = 0;
	private static _lastRequest = 0;
	private static _timeout: NodeJS.Timeout;

	static Provider({ children }: { children: ReactElement }): ReactElement {
		const { isDocportal, isStatic, isStaticCli } = usePlatform();
		const isRevision = useIsRevision();
		const catalogName = useCatalogPropsStore((state) => state.data?.name);
		const { isReadOnly } = PageDataContextService.value.conf;

		const [index, setIndex] = useState<Map<string, FileStatus>>(new Map());
		const [overview, setOverview] = useState<TotalOverview>({
			added: 0,
			deleted: 0,
			modified: 0,
		});

		GitIndexService._apiUrlCreator = useApiUrlCreator();
		GitIndexService._catalogName = useCatalogPropsStore((s) => s.data?.name);
		GitIndexService._setIndex = setIndex;
		GitIndexService._setOverview = setOverview;

		GitIndexService._enabled = PageDataContextService.value.isArticle;

		if (!isDocportal && !isStatic && !isStaticCli) {
			const enabled = !isReadOnly || isRevision;
			const callback = useCallback(
				(ev: OnSettledCommandEv) => {
					if (!enabled) return;
					GitIndexService._onSettledCommand(ev);
				},
				[enabled],
			);
			// Settled, not done: a failed or cancelled publish still commits and rolls the commit back.
			useApiEvent("on-settled-command", callback);

			useLayoutEffect(() => {
				if (!enabled) return;
				GitIndexService._updateNow();
			}, [enabled, catalogName]);
		}

		const value = useMemo(() => ({ index, overview }), [index, overview]);
		return <GitIndexContext.Provider value={value}>{children}</GitIndexContext.Provider>;
	}

	static addIndexChangingCommand(command: string) {
		indexChangingCommands.add(command);
	}

	static getStatus() {
		return useContext(GitIndexContext).index;
	}

	static getStatusByPath(path: Path | string) {
		return useContext(GitIndexContext).index.get(typeof path === "string" ? path : path.value);
	}

	static hasConflictByPath(path: Path | string) {
		return (
			useContext(GitIndexContext).index.get(typeof path === "string" ? path : path.value) === FileStatus.conflict
		);
	}

	static getOverview(): TotalOverview {
		return useContext(GitIndexContext).overview;
	}

	static refresh() {
		const lastRun = Date.now() - GitIndexService._lastRun;
		if (GitIndexService._timeout || lastRun < GitIndexService._debounceTime) {
			GitIndexService._scheduleUpdate();
			return;
		}

		void GitIndexService._update();
	}

	private static _onSettledCommand({ command }: OnSettledCommandEv) {
		if (INDEX_CHANGING_COMMANDS.has(command)) GitIndexService.refresh();
	}

	private static _scheduleUpdate() {
		clearTimeout(GitIndexService._timeout);
		GitIndexService._timeout = setTimeout(() => {
			GitIndexService._timeout = undefined;
			void GitIndexService._update();
		}, GitIndexService._debounceTime);
	}

	private static _updateNow() {
		clearTimeout(GitIndexService._timeout);
		GitIndexService._timeout = undefined;
		void GitIndexService._update();
	}

	private static async _update() {
		const catalogName = GitIndexService._catalogName;
		const request = ++GitIndexService._lastRequest;
		const endpoint = GitIndexService._apiUrlCreator.getVersionControlStatuses();
		const res = await FetchService.fetch<ClientGitStatus[]>(endpoint);
		const data = await res.json();
		if (request !== GitIndexService._lastRequest) return;

		const iter: [string, FileStatus][] = data?.map?.((s) => [s.path, s.status]) || [];

		const overview = iter.reduce(
			(acc, [, status]) => {
				if (status === FileStatus.new) acc.added++;
				if (status === FileStatus.delete) acc.deleted++;
				if (status === FileStatus.modified) acc.modified++;
				return acc;
			},
			{ added: 0, deleted: 0, modified: 0 },
		);

		if (catalogName === GitIndexService._catalogName) {
			GitIndexService._setIndex?.(new Map(iter));
			GitIndexService._setOverview?.(overview);
		}
		GitIndexService._lastRun = Date.now();

		// A revision's statuses are the files of its commit, not changes waiting to be published.
		if (catalogName && !endpoint.query?.commitOid) {
			const changed = iter.filter(([, status]) => status !== FileStatus.current).length;
			GitIndexService.events.emitSync("index-changed", { catalogName, changed });
		}

		// A catalog open on a commit lists that commit, not the local changes the marks are about.
		if (catalogName && Array.isArray(data) && getCatalogNameWithoutCommitOid(catalogName) === catalogName) {
			const prefix = `${catalogName}/`;
			const changed = iter
				.filter(([path, status]) => status !== FileStatus.current && path.startsWith(prefix))
				.map(([path]) => path.slice(prefix.length));
			restorePending.keepChanged(catalogName, new Set(changed));
		}
	}
}
