import useIsOffline from "@ext/errorHandlers/hooks/useIsOffline";
import { usePublishBlockedReason } from "@ext/git/core/GitPublish/usePublishBlockedReason";
import t from "@ext/localization/locale/translate";

/** Why the open catalog's changes cannot be published right now, as the publish button says it; nothing when they can. */
export const usePublishDisabledReason = (): string | undefined => {
	const isOffline = useIsOffline();
	const blocked = usePublishBlockedReason();

	if (isOffline) return t("disabled-reason.publish-offline");
	return blocked;
};
