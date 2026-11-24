import { MAX_FILE_SIZE_MB } from "@core/Resource/assertMaxFileSize";
import ModalToOpenService from "@core-ui/ContextServices/ModalToOpenService/ModalToOpenService";
import ModalToOpen from "@core-ui/ContextServices/ModalToOpenService/model/ModalsToOpen";
import t, { type TranslationKey } from "@ext/localization/locale/translate";
import type {
	VideoProblemAnswer,
	VideoProblemDialogProps,
} from "@ext/markdown/elements/video/edit/components/VideoProblemDialog";
import type { AlertConfirmProps } from "@ui-kit/AlertDialog/templates/AlertConfirm";
import { toast } from "@ui-kit/Toast";

type AlertTexts = Pick<AlertConfirmProps, "title" | "description" | "cancelText" | "confirmText">;

const openAlert = (texts: AlertTexts) =>
	new Promise<boolean>((resolve) => {
		const close = (confirmed: boolean) => {
			ModalToOpenService.removeModal(id);
			resolve(confirmed);
		};
		const id = ModalToOpenService.addModal<AlertConfirmProps>(ModalToOpen.AlertConfirm, {
			...texts,
			status: "warning",
			icon: "triangle-alert",
			onConfirm: texts.confirmText ? () => close(true) : undefined,
			onCancel: () => close(false),
		});
	});

export const alertNotVideoFormat = () =>
	openAlert({
		title: t("editor.video.error.no-video.title"),
		description: t("editor.video.error.no-video.body"),
		cancelText: t("ok"),
	});

export const askAboutVideoProblem = (props: Omit<VideoProblemDialogProps, "onClose">) =>
	new Promise<VideoProblemAnswer | null>((resolve) => {
		const id = ModalToOpenService.addModal<VideoProblemDialogProps>(ModalToOpen.VideoProblem, {
			...props,
			onClose: (answer) => {
				ModalToOpenService.removeModal(id);
				resolve(answer);
			},
		});
	});

export const alertVideoOutsideLfs = () =>
	openAlert({
		title: t("editor.video.error.no-lfs.title"),
		description: t("editor.video.error.no-lfs.body"),
		cancelText: t("ok"),
	});

export const alertVideoOverLimit = () =>
	openAlert({
		title: t("editor.video.error.over-limit.title", { maxSizeMb: MAX_FILE_SIZE_MB }),
		description: t("editor.video.error.over-limit.body"),
		cancelText: t("ok"),
	});

export const alertVideoTooLargeToRead = () =>
	openAlert({
		title: t("editor.video.error.too-large.title"),
		description: t("editor.video.error.too-large.body"),
		cancelText: t("ok"),
	});

interface LeftOutTexts {
	title: TranslationKey;
	body: TranslationKey;
}

const toastVideosLeftOut = (names: string[], one: LeftOutTexts, many: LeftOutTexts) => {
	const texts = names.length === 1 ? one : many;
	toast(t(texts.title), {
		status: "warning",
		icon: "triangle-alert",
		// The toast shows a description only in its large layout.
		size: "lg",
		description: t(texts.body, { names: names.join(", ") }),
	});
};

export const toastVideoUploadStopped = (names: string[]) =>
	toastVideosLeftOut(
		names,
		{ title: "editor.video.error.upload-stopped.title", body: "editor.video.error.upload-stopped.body" },
		{ title: "editor.video.error.upload-stopped.title-many", body: "editor.video.error.upload-stopped.body-many" },
	);

export const toastVideoUploadStoppedForRevision = (names: string[]) =>
	toastVideosLeftOut(
		names,
		{ title: "editor.video.error.upload-stopped.title", body: "editor.video.error.upload-stopped.revision-body" },
		{
			title: "editor.video.error.upload-stopped.title-many",
			body: "editor.video.error.upload-stopped.revision-body-many",
		},
	);

export const toastVideosNotAdded = (names: string[]) =>
	toastVideosLeftOut(
		names,
		{ title: "editor.video.error.not-added.title", body: "editor.video.error.not-added.body" },
		{ title: "editor.video.error.not-added.title-many", body: "editor.video.error.not-added.body-many" },
	);

let notBroughtShown: Promise<boolean> | null = null;

export const alertVideoNotBrought = (): Promise<boolean> => {
	notBroughtShown ??= openAlert({
		title: t("editor.video.error.not-brought.title"),
		description: t("editor.video.error.not-brought.body"),
		cancelText: t("ok"),
	}).finally(() => {
		notBroughtShown = null;
	});
	return notBroughtShown;
};
