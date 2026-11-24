import { useArticlePropsStore } from "@core-ui/stores/ArticlePropsStore/ArticlePropsStore.provider";
import { isSurvey } from "@ext/quiz/models/quizMode";

export const useIsSurvey = (): boolean => useArticlePropsStore((store) => isSurvey(store?.data.quiz));
