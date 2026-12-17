import type { AdminNavigateFunction } from "@ext/enterprise/components/admin/hooks/useAdminPage";
import { adminPageDescriptors, getGroupTargetPage } from "@ext/enterprise/model/AdminPageModel";
import type { Page } from "@ext/enterprise/types/Page";
import { getAdminPageTitle } from "@ext/enterprise/utils/getAdminPageTitle";
import t from "@ext/localization/locale/translate";
import { translateSettings, useSettingsSearch } from "@ext/settings/components/shared";
import { useCallback, useMemo } from "react";
import { ADMIN_SETTINGS, type AdminSettingId } from "./adminSettingsRegistry";

interface AdminSettingsAvailability {
	suggestionsEnabled: boolean;
	guestsEnabled: boolean;
	lfsAuto: boolean;
	feedbackEnabled: boolean;
	ratingScale: boolean;
}

interface UseAdminSettingsSearchProps {
	query: string;
	onQueryChange: (query: string) => void;
	tryNavigate: AdminNavigateFunction;
	availability: AdminSettingsAvailability;
}

const SUGGESTION_DETAILS = new Set<AdminSettingId>([
	"search.suggestions.limit",
	"search.suggestions.minUsers",
	"search.suggestions.days",
]);
const GUEST_DETAILS = new Set<AdminSettingId>(["guests.session-duration", "guests.whitelist"]);
const FEEDBACK_DETAILS = new Set<AdminSettingId>([
	"feedback.rating.yes-no",
	"feedback.rating.explain-up-to",
	"feedback.rating.explain-at-no",
]);

const isAvailable = (
	id: AdminSettingId,
	{ suggestionsEnabled, guestsEnabled, lfsAuto, feedbackEnabled, ratingScale }: AdminSettingsAvailability,
) =>
	(suggestionsEnabled || !SUGGESTION_DETAILS.has(id)) &&
	(guestsEnabled || !GUEST_DETAILS.has(id)) &&
	(lfsAuto ? id !== "workspace.lfs.patterns" : id !== "workspace.lfs.exclude") &&
	(feedbackEnabled || !FEEDBACK_DETAILS.has(id)) &&
	(ratingScale ? id !== "feedback.rating.explain-at-no" : id !== "feedback.rating.explain-up-to");

export const useAdminSettingsSearch = ({
	query,
	onQueryChange,
	tryNavigate,
	availability,
}: UseAdminSettingsSearchProps) => {
	const { suggestionsEnabled, guestsEnabled, lfsAuto, feedbackEnabled, ratingScale } = availability;
	const settings = useMemo(
		() =>
			translateSettings(ADMIN_SETTINGS, t).filter((setting) =>
				isAvailable(setting.id as AdminSettingId, {
					suggestionsEnabled,
					guestsEnabled,
					lfsAuto,
					feedbackEnabled,
					ratingScale,
				}),
			),
		[suggestionsEnabled, guestsEnabled, lfsAuto, feedbackEnabled, ratingScale],
	);
	const openPage = useCallback(
		(page: Page) => {
			const descriptor = adminPageDescriptors[page];
			const target = descriptor?.type === "group" ? getGroupTargetPage(descriptor) : page;
			return tryNavigate(target);
		},
		[tryNavigate],
	);

	return useSettingsSearch({
		query,
		onQueryChange,
		settings,
		locationLabel: getAdminPageTitle,
		openLocation: openPage,
	});
};
