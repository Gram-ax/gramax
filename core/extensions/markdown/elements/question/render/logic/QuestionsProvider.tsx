import PageDataContext from "@core-ui/ContextServices/PageDataContext";
import Workspace from "@core-ui/ContextServices/Workspace";
import { usePlatform } from "@core-ui/hooks/usePlatform";
import { useArticlePropsStore } from "@core-ui/stores/ArticlePropsStore/ArticlePropsStore.provider";
import { useCatalogPropsStore } from "@core-ui/stores/CatalogPropsStore/CatalogPropsStore.provider";
import {
	createQuestionsStore,
	inDocumentOrder,
	type QuestionsStore,
	type QuestionsStoreState,
	type StoredQuestion,
} from "@ext/markdown/elements/question/render/logic/QuestionsStore";
import { QuizAttemptProvider } from "@ext/quiz/attempts/QuizAttemptProvider";
import { toIsoDate } from "@ext/quiz/logic/isoDate";
import { getQuizDraftKey } from "@ext/quiz/logic/quizDraft";
import type { QuizSettings } from "@ext/quiz/models/types";
import { createContext, memo, type ReactNode, useContext, useEffect, useMemo, useRef } from "react";
import { useStoreWithEqualityFn } from "zustand/traditional";

export type QuestionsStoreApi = ReturnType<typeof createQuestionsStore>;
interface QuestionsProviderProps {
	path: string;
	questions: Record<string, StoredQuestion>;
	initialStateType?: QuestionsStoreState["type"];
	children: ReactNode;
}
export const QuestionsContext = createContext<QuestionsStoreApi>(null);
export const useQuestionsStore = <T,>(
	selector: (store: QuestionsStore) => T,
	equalityFn?: (a: T, b: T) => boolean,
): T => {
	const store = useContext(QuestionsContext);
	if (store === null) throw new Error("useQuestionsStore must be used within Question");
	return useStoreWithEqualityFn(store, selector, equalityFn);
};
const EMPTY_SETTINGS: QuizSettings = {};

export const QuestionsProvider = memo(({ children, questions, path, initialStateType }: QuestionsProviderProps) => {
	const { isDocportal } = usePlatform();
	const workspace = Workspace.current();
	const email = PageDataContext.value?.user?.info?.mail;
	const catalog = useCatalogPropsStore((state) => state.data?.name);
	const settings = useArticlePropsStore((store) => store?.data?.quiz) ?? EMPTY_SETTINGS;
	const definitions = useMemo(() => JSON.stringify(inDocumentOrder(questions ?? {})), [questions]);
	const scope = JSON.stringify([workspace?.path, catalog, email?.toLowerCase(), path, definitions, initialStateType]);
	const storeRef = useRef<{ scope: string; store: QuestionsStoreApi }>(null);
	if (!storeRef.current || storeRef.current.scope !== scope)
		storeRef.current = { scope, store: createQuestionsStore(questions, initialStateType) };
	const store = storeRef.current.store;
	useEffect(() => store.getState().applyDateDefaults(toIsoDate(new Date())), [store]);
	const enabled =
		initialStateType === undefined &&
		!!workspace?.enterprise?.gesUrl &&
		!!workspace.enterprise.modules?.quiz &&
		isDocportal &&
		!!email &&
		!!catalog &&
		Object.keys(questions ?? {}).length > 0;
	const readerScope =
		enabled && workspace && email && catalog
			? getQuizDraftKey({ workspace: workspace.path, catalog, path, email })
			: null;
	return (
		<QuestionsContext.Provider value={store}>
			<QuizAttemptProvider
				enabled={enabled}
				path={path}
				questions={store}
				scope={readerScope}
				settings={settings}
			>
				{children}
			</QuizAttemptProvider>
		</QuestionsContext.Provider>
	);
});
