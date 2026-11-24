import type UiLanguage from "@ext/localization/core/model/Language";
import t from "@ext/localization/locale/translate";
import { createParagraph } from "@ext/wordExport/createParagraph";
import { createContent } from "@ext/wordExport/TextWordGenerator";
import { NON_BREAKING_SPACE, WordFontStyles } from "./options/wordExportSettings";

const errorRun = (objectType: string, language: UiLanguage) =>
	createContent(NON_BREAKING_SPACE + t("word.error-rendering", { objectType }, language) + NON_BREAKING_SPACE, {
		style: WordFontStyles.error,
	});

export const errorWordLayout = async (objectType: string, language: UiLanguage) => [
	await createParagraph([await errorRun(objectType, language)]),
];

/** For an element inside a line of text: a paragraph there would nest in the line's paragraph, which Word cannot open. */
export const errorWordInlineLayout = async (objectType: string, language: UiLanguage) => [
	await errorRun(objectType, language),
];
