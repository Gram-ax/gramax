import t, { type TranslationKey } from "@ext/localization/locale/translate";

/** The check's short name: «Название», «Ссылки». */
export const getGroupName = (group: string) => t(`check-${group}` as TranslationKey);

/** The statement the check holds the catalog to — true when the group is green, broken when it is not. */
export const getGroupRule = (group: string) => t(`check-${group}-rule` as TranslationKey);
