import PageDataContext from "@core-ui/ContextServices/PageDataContext";
import Workspace from "@core-ui/ContextServices/Workspace";
import { useCatalogPropsStore } from "@core-ui/stores/CatalogPropsStore/CatalogPropsStore.provider";
import { QuestionsContext } from "@ext/markdown/elements/question/render/logic/QuestionsProvider";
import { inDocumentOrder } from "@ext/markdown/elements/question/render/logic/QuestionsStore";
import {
	getQuestionsSignature,
	getQuizDraftKey,
	type QuizDraft,
	readQuizDraft,
	removeLegacyQuestionsStorage,
	removeQuizDraft,
} from "@ext/quiz/logic/quizDraft";
import { bindQuizDraftWriter } from "@ext/quiz/logic/quizDraftWriter";
import { useCallback, useContext, useEffect, useMemo } from "react";

export interface QuizDraftHandle {
	read: () => QuizDraft | null;
	remove: () => void;
	watch: () => () => void;
}

/** Without a reader email there is no key: a draft must never leak between readers of one browser. */
export const useQuizDraft = (path: string, enabled: boolean): QuizDraftHandle => {
	const store = useContext(QuestionsContext);
	const workspace = Workspace.current()?.path;
	const email = PageDataContext.value?.user?.info?.mail;
	const catalog = useCatalogPropsStore((state) => state.data?.name);

	const signature = useMemo(() => getQuestionsSignature(inDocumentOrder(store.getState().questions)), [store]);
	const key = useMemo(
		() => (enabled && workspace && email && catalog ? getQuizDraftKey({ workspace, catalog, path, email }) : null),
		[enabled, workspace, email, catalog, path],
	);

	useEffect(removeLegacyQuestionsStorage, []);

	const watch = useCallback(() => {
		if (!key) return () => {};
		return bindQuizDraftWriter(store, key, signature);
	}, [store, key, signature]);

	const read = useCallback(() => (key ? readQuizDraft(key, signature) : null), [key, signature]);
	const remove = useCallback(() => {
		if (key) removeQuizDraft(key);
	}, [key]);
	return useMemo(() => ({ read, remove, watch }), [read, remove, watch]);
};
