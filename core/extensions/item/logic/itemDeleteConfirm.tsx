import { getExecutingEnvironment } from "@app/resolveModule/env";
import t from "@ext/localization/locale/translate";
import type { ConfirmOptions } from "@ui-kit/ConfirmPopover";
import type { ReactNode } from "react";

const Description = ({ text }: { text: string }) => (
	<span
		dangerouslySetInnerHTML={{
			// biome-ignore lint/style/useNamingConvention: expected
			__html: text,
		}}
	/>
);

export const itemDeleteConfirm = (
	title: string,
	count: number,
	isMultilingual: boolean,
	note?: ReactNode,
): ConfirmOptions => {
	const isSection = count > 0;
	const description = isSection
		? t("article.actions.delete.section.body", { title, count: `(${count})` })
		: t("article.actions.delete.article.body", { title });
	const languagesNote = isMultilingual ? ` ${t("article.actions.delete.other-languages")}` : "";
	const trashNote = getExecutingEnvironment() === "tauri" ? ` ${t("article.actions.delete.restore-from-trash")}` : "";

	return {
		title: isSection ? t("article.actions.delete.section.title") : t("article.actions.delete.article.title"),
		description: (
			<>
				<Description text={`${description}${languagesNote}${trashNote}`} />
				{note}
			</>
		),
		cancelText: t("article.actions.delete.buttons.secondary"),
		confirmText: t("article.actions.delete.buttons.primary"),
		confirmCount: isSection ? count + 1 : undefined,
		status: "error",
		icon: "triangle-alert",
	};
};

/**
 * Asks before deleting several selected rows, worded as the other actions on a selection: no names and no number in
 * the text, the number only on the button. `total` counts every article the deletion takes, the nested ones included.
 * `note` goes under the text, as with a single article: the warning about files that could not be checked.
 */
export const itemsDeleteConfirm = (
	selected: number,
	total: number,
	isMultilingual: boolean,
	note?: ReactNode,
): ConfirmOptions => {
	const notes = [
		t("article.actions.delete.selection.body"),
		total > selected && t("article.actions.delete.selection.nested"),
		isMultilingual && t("article.actions.delete.selection.other-languages"),
		getExecutingEnvironment() === "tauri" && t("article.actions.delete.selection.restore-from-trash"),
	];
	const text = notes.filter(Boolean).join(" ");

	return {
		title: t("article.actions.delete.selection.title"),
		description: note ? (
			<>
				{text}
				{note}
			</>
		) : (
			text
		),
		cancelText: t("article.actions.delete.buttons.secondary"),
		confirmText: t("article.actions.delete.buttons.primary"),
		confirmCount: total,
		status: "error",
		icon: "triangle-alert",
	};
};
