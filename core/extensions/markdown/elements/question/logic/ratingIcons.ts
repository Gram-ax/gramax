import type { TranslationKey } from "@ext/localization/locale/translate";

export interface RatingIcon {
	code: string;
	label: TranslationKey;
}

export const RATING_ICONS: readonly RatingIcon[] = [
	{ code: "star", label: "editor.question.rating.icons.star" },
	{ code: "heart", label: "editor.question.rating.icons.heart" },
	{ code: "flame", label: "editor.question.rating.icons.flame" },
];

export const DEFAULT_RATING_ICON = RATING_ICONS[0];

export const getRatingIcon = (code: unknown): RatingIcon =>
	RATING_ICONS.find((icon) => icon.code === code) ?? DEFAULT_RATING_ICON;
