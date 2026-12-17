import { useRouter } from "@core/Api/useRouter";
import getCommitOidFromPathname from "@ext/git/actions/Revisions/logic/utils/getCommitOidFromPathname";
import { getLiveDiffState, setLiveDiffState } from "@ext/git/core/Diff/components/store/DiffPreferenceStore";
import { useCallback } from "react";

export const useLeaveDiffView = () => {
	const router = useRouter();

	return useCallback(() => {
		const isRevision = Boolean(
			getCommitOidFromPathname(router.query?.scope) || getCommitOidFromPathname(router.path),
		);
		const wasLiveDiff = !isRevision && getLiveDiffState().liveDiffEnabled;
		setLiveDiffState(false, undefined);
		if (router.query?.diff !== "1") {
			if (wasLiveDiff && typeof refreshPage === "function") void refreshPage();
			return;
		}
		router.pushQuery({ ...router.query, diff: undefined, oldScope: undefined, scope: undefined });
	}, [router]);
};
