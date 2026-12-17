import { useCanCloneAgain } from "@components/HomePage/CardParts/useCanManageClone";
import { makeGitShareData } from "@ext/git/actions/Clone/logic/makeGitShareData";
import { useCloneRepo } from "@ext/git/actions/Clone/logic/useCloneRepo";
import getUrlFromShareData from "@ext/git/core/GitPathnameHandler/clone/logic/getUrlFromShareData";
import type GitStorageData from "@ext/git/core/model/GitStorageData";
import type { CatalogLink } from "@ext/navigation/NavigationLinks";
import useStorage from "@ext/storage/logic/utils/useStorage";
import type CloneArgs from "@ext/storage/models/CloneArgs";
import { useMemo } from "react";

type CloneRetryControls = {
	/** The server would accept the clone done again. */
	canCloneAgain: boolean;
	/** Also re-runnable from here: the storage the catalog came from is connected and the remote is known. */
	canRetry: boolean;
	retry: () => void;
};

/**
 * Re-runs the clone of the catalog the card shows. A failed clone took its folder with `.git` along, so its card
 * carries the arguments the clone was started with; a broken repository is still on disk and its pathname names the remote.
 */
const useCloneRetry = (link: CatalogLink, onStarted?: () => void): CloneRetryControls => {
	const shareData = useMemo(() => makeGitShareData(link.pathname), [link.pathname]);

	const args = useMemo<CloneArgs | null>(() => {
		if (link.cloneArgs) return link.cloneArgs;
		if (!shareData.group || !shareData.name) return null;
		return { url: getUrlFromShareData(shareData), sourceName: shareData.domain };
	}, [link.cloneArgs, shareData]);

	const source = useStorage(args?.sourceName);
	const canCloneAgain = useCanCloneAgain(link.name, source);

	const { startClone } = useCloneRepo({
		storageData: {
			url: args?.url,
			name: link.name,
			source,
		} as GitStorageData,
		branch: args?.branch,
		isBare: args?.isBare,
		skipLfsPull: args?.skipLfsPull,
		skipCheck: true,
		// A failed clone has no catalog to reopen: its retry ends on the page the user is on, as the clone did.
		redirectOnClone: link.cloneArgs ? undefined : link.pathname,
		deleteIfExists: true,
		onError: () => refreshPage(),
		onStart: () => {
			onStarted?.();
			refreshPage();
		},
	});

	return {
		canCloneAgain,
		canRetry: canCloneAgain && !!source && !!args,
		retry: () => void startClone(),
	};
};

export default useCloneRetry;
