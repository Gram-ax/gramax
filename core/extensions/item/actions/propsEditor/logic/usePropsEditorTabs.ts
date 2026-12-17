import {
	isObjectNotificationTab,
	type ObjectNotificationTab,
	objectNotificationTabs,
} from "@ext/enterprise/notifications/subscriptions/objectNotificationsTab";
import type { PropsEditorFormValues } from "@ext/item/actions/propsEditor/logic/propsEditorFormSchema";
import t from "@ext/localization/locale/translate";
import type { SidebarItem } from "@ext/settings/components/AppSettingsSidebarTabsRenderer";
import { useCallback, useMemo, useState } from "react";
import type { FieldErrors } from "react-hook-form";

export type PropsEditorTab = "general" | "quiz" | "aliases" | ObjectNotificationTab;

const GENERAL_FIELDS = ["title", "description", "fileName", "expanded", "searchPhrases"] as const;

export const getPropsEditorTabs = (
	showQuiz: boolean,
	showNotifications = false,
	showSubscribers = false,
	canEdit = true,
): SidebarItem[] => [
	...(canEdit
		? [
				{
					type: "button" as const,
					key: "general",
					icon: "settings" as const,
					label: t("forms.article-edit-props.tabs.general"),
				},
				...(showQuiz
					? [
							{
								type: "button" as const,
								key: "quiz",
								icon: "graduation-cap" as const,
								label: t("forms.article-edit-props.tabs.quiz"),
							},
						]
					: []),
				{
					type: "button" as const,
					key: "aliases",
					icon: "link" as const,
					label: t("forms.article-edit-props.tabs.aliases"),
				},
			]
		: []),
	...(showNotifications ? objectNotificationTabs(showSubscribers) : []),
];

export const getTabWithError = (errors: FieldErrors<PropsEditorFormValues>): PropsEditorTab | null => {
	if (GENERAL_FIELDS.some((field) => errors[field])) return "general";
	if (errors.quiz) return "quiz";
	if (errors.aliases) return "aliases";
	return null;
};

export const usePropsEditorTabs = (
	showQuiz: boolean,
	initialTab: PropsEditorTab = "general",
	showNotifications = false,
	showSubscribers = false,
	canEdit = true,
) => {
	const [selectedTab, setActiveTab] = useState(initialTab);
	const items = useMemo(
		() => getPropsEditorTabs(showQuiz, showNotifications, showSubscribers, canEdit),
		[showQuiz, showNotifications, showSubscribers, canEdit],
	);
	const fallbackTab =
		showNotifications && (!canEdit || isObjectNotificationTab(selectedTab)) ? "notifications" : "general";
	const activeTab = items.some((item) => item.key === selectedTab) ? selectedTab : fallbackTab;

	const revealError = useCallback(
		(errors: FieldErrors<PropsEditorFormValues>) => {
			const tab = getTabWithError(errors);
			if (!tab || (!showQuiz && tab === "quiz")) return;
			setActiveTab(tab);
		},
		[showQuiz],
	);

	return { items, activeTab, setActiveTab, revealError };
};
