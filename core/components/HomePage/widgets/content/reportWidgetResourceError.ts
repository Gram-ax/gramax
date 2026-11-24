import t from "@ext/localization/locale/translate";
import { toast } from "@ui-kit/Toast";

export const reportWidgetResourceError = (error: unknown) => {
	toast(t("file-upload-failed-one"), {
		status: "error",
		description: error instanceof Error ? error.message : String(error),
	});
};
