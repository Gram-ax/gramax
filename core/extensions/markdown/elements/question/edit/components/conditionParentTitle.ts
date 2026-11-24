import t from "@ext/localization/locale/translate";

export const conditionParentTitle = ({ title, ordinal }: { title: string; ordinal: number }) =>
	title || `${t("quiz.info.question")} ${ordinal}`;
