import generateUniqueID from "@core/utils/generateUniqueID";
import t from "@ext/localization/locale/translate";
import type { MatrixColumn } from "@ext/markdown/elements/question/types";

const LIKERT_KEYS = ["strongly-disagree", "disagree", "neutral", "agree", "strongly-agree"] as const;

export const getLikertColumns = (): MatrixColumn[] =>
	LIKERT_KEYS.map((key) => ({ id: generateUniqueID(), title: t(`editor.question.matrix.likert.${key}`) }));

export const getDefaultMatrixColumns = getLikertColumns;
