import { useAdminNavigation } from "@ext/enterprise/components/admin/contexts/AdminNavigationContext";
import { Page } from "@ext/enterprise/types/Page";
import { useCallback, useState } from "react";

export type QuizTab = "forms" | "answers";

type QuizView = { tab: QuizTab } | { tab: "form"; articleId: number; version: string | null; title: string };

export const useQuizView = () => {
	const { pageParams } = useAdminNavigation(Page.QUIZ);
	const [view, setView] = useState<QuizView>(() => ({ tab: pageParams?.tests?.length ? "answers" : "forms" }));

	const openForm = useCallback(
		(articleId: number, title: string, version: string | null = null) =>
			setView({ tab: "form", articleId, version, title }),
		[],
	);
	const back = useCallback(() => setView({ tab: "forms" }), []);
	const setTab = useCallback((tab: QuizTab) => setView({ tab }), []);

	return { view, openForm, back, setTab };
};
