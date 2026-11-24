import type { QuizMode, QuizSettings } from "@ext/quiz/models/types";

export const getQuizMode = (quiz: QuizSettings | null | undefined): QuizMode => quiz?.mode ?? "test";

export const isSurvey = (quiz: QuizSettings | null | undefined): boolean => getQuizMode(quiz) === "survey";
