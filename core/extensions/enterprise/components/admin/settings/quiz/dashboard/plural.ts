import t, { pluralize } from "@ext/localization/locale/translate";

type Noun = "person" | "day" | "answer";

export const countOf = (count: number, noun: Noun): string => {
	const form = (name: "one" | "few" | "many") => t(`enterprise.admin.quiz.dashboard.plural.${noun}.${name}`);
	return pluralize(count, { one: form("one"), few: form("few"), many: form("many") });
};
