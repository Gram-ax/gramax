import Workspace from "@core-ui/ContextServices/Workspace";
import { usePlatform } from "@core-ui/hooks/usePlatform";
import {
	createQuestionsStore,
	type QuestionsStore,
	type SelectedAnswer,
} from "@ext/markdown/elements/question/render/logic/QuestionsStore";
import { toIsoDate } from "@ext/quiz/logic/isoDate";
import { createContext, memo, type ReactNode, useContext, useEffect, useMemo, useRef } from "react";
import { useStoreWithEqualityFn } from "zustand/traditional";
import { LocalQuestionsStorage } from "./LocalQuestionsStorage";
import { type StoredQuestion, useIsAnsweredToTest } from "./QuestionsStore";

export type QuestionsStoreApi = ReturnType<typeof createQuestionsStore>;

interface QuestionsProviderProps {
	path: string;
	questions: Record<string, StoredQuestion>;
	children: ReactNode;
}

export interface QuestionStorage {
	getQuestion: (questionId: string) => unknown;
	saveQuestion: (questionId: string, answers: SelectedAnswer) => void;
	clearQuestions: () => void;
}

export const QuestionsContext = createContext<QuestionsStoreApi>(null);

export const useQuestionsStore = <T,>(
	selector: (store: QuestionsStore) => T,
	equalityFn?: (a: T, b: T) => boolean,
): T => {
	const questionsStoreContext = useContext(QuestionsContext);

	if (questionsStoreContext === null) throw new Error("useQuestionsStore must be used within Question");
	return useStoreWithEqualityFn(questionsStoreContext, selector, equalityFn);
};

const ChildrenOfProvider = ({
	children,
	path,
	hasQuestions,
}: {
	children: ReactNode;
	path: string;
	hasQuestions: boolean;
}) => {
	const { isDocportal } = usePlatform();
	const workspace = Workspace.current();
	const deps = useMemo(() => [path], [path]);

	useIsAnsweredToTest(deps, !!workspace?.enterprise?.gesUrl && isDocportal && hasQuestions);
	return children;
};

export const QuestionsProvider = memo(({ children, questions, path }: QuestionsProviderProps) => {
	const storeRef = useRef<QuestionsStoreApi>(null);
	const localStorageRef = useRef<LocalQuestionsStorage>(new LocalQuestionsStorage(path));

	if (!storeRef.current || localStorageRef.current.path !== path) {
		localStorageRef.current.setPath(path);
		storeRef.current = createQuestionsStore(questions, localStorageRef.current);
	}

	const store = storeRef.current;
	useEffect(() => store.getState().applyDateDefaults(toIsoDate(new Date())), [store]);

	return (
		<QuestionsContext.Provider value={store}>
			<ChildrenOfProvider hasQuestions={!!questions && Object.keys(questions).length > 0} path={path}>
				{children}
			</ChildrenOfProvider>
		</QuestionsContext.Provider>
	);
});
