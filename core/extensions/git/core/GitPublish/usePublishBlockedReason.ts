import PageDataContextService from "@core-ui/ContextServices/PageDataContext";
import { useIsRevision } from "@ext/git/actions/Revisions/logic/hooks/useIsRevision";
import t from "@ext/localization/locale/translate";

/** Why the open catalog's changes cannot be published whatever the network does; nothing when they can. */
export const usePublishBlockedReason = (): string | undefined => {
	const { isReadOnly } = PageDataContextService.value.conf;
	const isRevision = useIsRevision();

	if (isReadOnly) return isRevision ? t("git.publish.error.at-revision") : t("git.publish.error.main-branch");
	return undefined;
};
