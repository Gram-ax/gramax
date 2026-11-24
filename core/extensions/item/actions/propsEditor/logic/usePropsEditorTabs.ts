import type { PropsEditorFormValues } from "@ext/item/actions/propsEditor/logic/propsEditorFormSchema";
import t from "@ext/localization/locale/translate";
import type { SidebarItem } from "@ext/settings/components/AppSettingsSidebarTabsRenderer";
import { useCallback, useMemo, useState } from "react";
import type { FieldErrors } from "react-hook-form";

export type PropsEditorTab = "general" | "quiz" | "aliases";

const GENERAL_FIELDS = ["title", "description", "fileName", "expanded", "searchPhrases"] as const;

export const getPropsEditorTabs = (showQuiz: boolean): SidebarItem[] => [
	{ type: "button", key: "general", icon: "settings", label: t("forms.article-edit-props.tabs.general") },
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
	{ type: "button", key: "aliases", icon: "link", label: t("forms.article-edit-props.tabs.aliases") },
];

export const getTabWithError = (errors: FieldErrors<PropsEditorFormValues>): PropsEditorTab | null => {
	if (GENERAL_FIELDS.some((field) => errors[field])) return "general";
	if (errors.quiz) return "quiz";
	if (errors.aliases) return "aliases";
	return null;
};

export const usePropsEditorTabs = (showQuiz: boolean, initialTab: PropsEditorTab = "general") => {
	const [activeTab, setActiveTab] = useState<PropsEditorTab>(
		initialTab === "quiz" && !showQuiz ? "general" : initialTab,
	);
	const items = useMemo(() => getPropsEditorTabs(showQuiz), [showQuiz]);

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
